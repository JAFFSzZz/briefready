import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  analyzeRequestService,
  applyUpdatesService,
  generateBriefService,
  processReplyService,
  validateScopeService,
} from '../services/scopeEngine.js';
import {
  validateAnalyzeRequest,
  validateApplyUpdatesRequest,
  validateProcessReplyRequest,
  validateProjectPayload,
} from '../validation/schemas.js';
import { DEMO_PROJECT_ID } from '../db/seedDemo.js';
import {
  isDemoSession,
  requireAuth,
  requireCsrf,
  requireDemoProjectScope,
  requireNonDemo,
} from '../middleware/auth.js';
import { parseExpectedVersion } from '../repositories/projectRepo.js';
import { AppError } from '../utils/errors.js';

function getExpectedVersion(req, payloadProject = null) {
  if (req.body?.expectedVersion !== undefined) return req.body.expectedVersion;
  if (req.body?.version !== undefined) return req.body.version;
  if (payloadProject?.version !== undefined) return payloadProject.version;
  if (req.headers?.['if-match'] !== undefined) return req.headers['if-match'];
  return undefined;
}

export function createApiRouter({ config, db, projectRepo, llmCall, clientFactory } = {}) {
  const router = Router();
  const deps = { config, llmCall, clientFactory };

  const demoAiLimiter = rateLimit({
    windowMs: config?.demoAiRateLimitWindowMs || 15 * 60 * 1000,
    max: config?.demoAiRateLimitMax || 15,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !isDemoSession(req),
    handler: (_req, res) => {
      res.status(429).json({
        ok: false,
        code: 'DEMO_AI_RATE_LIMITED',
        error: 'Demo AI operation limit reached. Please wait a few minutes or create a free account.',
      });
    },
  });

  router.get('/health', async (_req, res) => {
    const database = db ? await db.checkHealth() : { configured: false, connected: false };
    res.json({
      ok: true,
      service: 'breifley-backend',
      environment: config.nodeEnv,
      provider: config.provider,
      model: config.model,
      aiConfigured: config.hasApiKey,
      mockMode: config.mockMode,
      database,
      timestamp: new Date().toISOString(),
    });
  });

  // All scope, analysis, brief, and reply endpoints require an authenticated session + CSRF token
  router.use(requireAuth, requireCsrf);

  async function resolveAuthoritativeProject(req, payloadProject, minRole = 'viewer') {
    const targetId = req.body?.projectId || payloadProject?.id;
    if (isDemoSession(req) && targetId !== DEMO_PROJECT_ID) {
      throw new AppError(403, 'DEMO_SCOPE_RESTRICTED', 'Demo sessions can only operate on the dedicated demo project.');
    }
    if (!projectRepo || !targetId) return { project: payloadProject, persisted: false };

    const isExplicitStateless = req.body?.stateless === true;
    const isPersistedRef =
      !isExplicitStateless &&
      (Boolean(req.body?.projectId) ||
        req.body?.expectedVersion !== undefined ||
        req.body?.version !== undefined ||
        payloadProject?.version !== undefined ||
        req.headers?.['if-match'] !== undefined ||
        (typeof targetId === 'string' && /^proj_[0-9a-f]{8}-[0-9a-f]{4}-/i.test(targetId)));

    try {
      const authorized = await projectRepo.getByIdForUser(targetId, req.user.id, minRole);
      return { project: authorized, persisted: true };
    } catch (err) {
      // Allow stateless execution only when payload is genuinely stateless (not a deleted persisted project)
      if (err.code === 'PROJECT_NOT_FOUND' && payloadProject && !isPersistedRef) {
        return { project: payloadProject, persisted: false };
      }
      throw err;
    }
  }

  router.post('/analyze', requireNonDemo, async (req, res, next) => {
    try {
      const input = validateAnalyzeRequest(req.body);
      const result = await analyzeRequestService(input, deps);

      if (req.body?.persist && projectRepo) {
        const created = await projectRepo.createForOwner(req.user, {
          name: input.name,
          category: input.category,
          text: input.text,
          source: result.source,
          fallbackReason: result.source === 'mock' ? 'Backend running in explicit dev mock mode' : null,
          analysisDuration: req.body.analysisDuration || null,
          messages: [{ id: input.messageId, type: 'original', text: input.text }],
          requirements: result.requirements,
          proposals: [],
        });
        return res.status(201).json({ ...result, project: created });
      }

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/validate-scope',
    requireDemoProjectScope((req) => req.body?.projectId || req.body?.project?.id),
    async (req, res, next) => {
    try {
      const rawProject = validateProjectPayload(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, rawProject, 'editor');

      if (persisted && projectRepo) {
        const expectedVersion = getExpectedVersion(req, rawProject);
        const { result, project: updated } = await projectRepo.saveScopeCheckForUser(project.id, req.user, {
          expectedVersion,
          compute: (authProject) => validateScopeService(authProject, deps),
        });
        return res.json({ ...result, project: updated });
      }

      const result = validateScopeService(project, deps);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/generate-brief',
    demoAiLimiter,
    requireDemoProjectScope((req) => req.body?.projectId || req.body?.project?.id),
    async (req, res, next) => {
    try {
      const rawProject = validateProjectPayload(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, rawProject, 'editor');

      if (persisted && projectRepo) {
        const expectedVersion = parseExpectedVersion(getExpectedVersion(req, rawProject));
        if (Number(project.version) !== expectedVersion) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            `Project was modified concurrently (expected version ${expectedVersion}, current version ${project.version}). Reload the latest project state and retry.`
          );
        }
      }

      const result = await generateBriefService(project, deps);

      if (persisted && projectRepo) {
        const expectedVersion = getExpectedVersion(req, rawProject);
        const updated = await projectRepo.updateMetadataForUser(project.id, req.user, {
          briefBase: { fields: { ...result.fields, name: project.name }, source: result.source },
          briefOverrides: {},
          expectedVersion,
        });
        return res.json({ ...result, project: updated });
      }

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/process-reply',
    demoAiLimiter,
    requireDemoProjectScope((req) => req.body?.projectId || req.body?.project?.id),
    async (req, res, next) => {
    try {
      const input = validateProcessReplyRequest(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, input.project, 'editor');

      if (persisted && projectRepo) {
        const expectedVersion = parseExpectedVersion(getExpectedVersion(req, input.project));
        if (Number(project.version) !== expectedVersion) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            `Project was modified concurrently (expected version ${expectedVersion}, current version ${project.version}). Reload the latest project state and retry.`
          );
        }
      }

      const messageId = persisted ? `msg_${project.messages.length + 1}` : input.messageId;
      const result = await processReplyService({ ...input, project, messageId }, deps);

      if (persisted && projectRepo) {
        const { project: updated, messageId: savedMessageId } = await projectRepo.saveReplyAndProposalsForUser(
          project.id,
          req.user,
          {
            text: input.text,
            proposals: result.proposals,
            unmatched: result.unmatched,
            source: result.source,
            expectedVersion: getExpectedVersion(req, input.project),
          }
        );
        return res.json({ ...result, messageId: savedMessageId, project: updated });
      }

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/apply-updates',
    requireDemoProjectScope((req) => req.body?.projectId || req.body?.project?.id),
    async (req, res, next) => {
    try {
      const input = validateApplyUpdatesRequest(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, input.project, 'owner');

      if (persisted && projectRepo) {
        const applied = await projectRepo.applyApprovedProposalForUser(
          project.id,
          req.user,
          input.proposal.id,
          {
            approved: input.approved,
            clientDecision: input.proposal?.decision,
            expectedVersion: getExpectedVersion(req, input.project),
          }
        );
        return res.json({ ...applied });
      }

      const result = applyUpdatesService({ ...input, project }, deps);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
