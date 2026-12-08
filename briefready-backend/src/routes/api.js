import { Router } from 'express';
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
import { requireAuth, requireCsrf } from '../middleware/auth.js';

export function createApiRouter({ config, db, projectRepo, llmCall, clientFactory } = {}) {
  const router = Router();
  const deps = { config, llmCall, clientFactory };

  router.get('/health', async (_req, res) => {
    const database = db ? await db.checkHealth() : { configured: false, connected: false };
    res.json({
      ok: true,
      service: 'briefready-backend',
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

  async function resolveAuthoritativeProject(req, payloadProject) {
    const targetId = req.body?.projectId || payloadProject?.id;
    if (!projectRepo || !targetId) return { project: payloadProject, persisted: false };
    try {
      const owned = await projectRepo.getByIdForOwner(targetId, req.user.id);
      return { project: owned, persisted: true };
    } catch (err) {
      // Allow stateless validation/brief only if projectId is not stored in DB at all
      if (err.code === 'PROJECT_NOT_FOUND' && payloadProject && !req.body?.projectId) {
        return { project: payloadProject, persisted: false };
      }
      throw err;
    }
  }

  router.post('/analyze', async (req, res, next) => {
    try {
      const input = validateAnalyzeRequest(req.body);
      const result = await analyzeRequestService(input, deps);

      if (req.body?.persist && projectRepo) {
        const created = await projectRepo.createForOwner(req.user.id, {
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

  router.post('/validate-scope', async (req, res, next) => {
    try {
      const rawProject = validateProjectPayload(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, rawProject);
      const result = validateScopeService(project, deps);

      if (persisted && projectRepo) {
        const updated = await projectRepo.updateMetadataForOwner(project.id, req.user.id, {
          scopeCheck: { ...result, source: result.source },
        });
        return res.json({ ...result, project: updated });
      }

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/generate-brief', async (req, res, next) => {
    try {
      const rawProject = validateProjectPayload(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, rawProject);
      const result = await generateBriefService(project, deps);

      if (persisted && projectRepo) {
        const updated = await projectRepo.updateMetadataForOwner(project.id, req.user.id, {
          briefBase: { fields: { ...result.fields, name: project.name }, source: result.source },
          briefOverrides: {},
        });
        return res.json({ ...result, project: updated });
      }

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/process-reply', async (req, res, next) => {
    try {
      const input = validateProcessReplyRequest(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, input.project);
      const messageId = persisted ? `msg_${project.messages.length + 1}` : input.messageId;
      const result = await processReplyService({ ...input, project, messageId }, deps);

      if (persisted && projectRepo) {
        const updated = await projectRepo.saveReplyAndProposalsForOwner(project.id, req.user.id, {
          messageId,
          text: input.text,
          proposals: result.proposals,
          unmatched: result.unmatched,
          source: result.source,
        });
        return res.json({ ...result, messageId, project: updated });
      }

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/apply-updates', async (req, res, next) => {
    try {
      const input = validateApplyUpdatesRequest(req.body);
      const { project, persisted } = await resolveAuthoritativeProject(req, input.project);

      const proposal = persisted
        ? project.proposals.find((p) => p.id === input.proposal.id) || input.proposal
        : input.proposal;

      const result = applyUpdatesService({ ...input, project, proposal }, deps);

      if (persisted && projectRepo) {
        const prevReq = project.requirements.find((r) => r.id === proposal.reqId);
        const nextReq =
          result.requirements.find((r) => r.id === proposal.reqId) ||
          result.requirements[result.requirements.length - 1];
        const latestHistory = nextReq?.history?.[nextReq.history.length - 1];

        const updated = await projectRepo.applyApprovedProposalInTx(
          project.id,
          req.user.id,
          proposal.id,
          result.requirements,
          latestHistory
            ? {
                reqId: nextReq.id,
                event: latestHistory.event,
                oldValue: prevReq ? prevReq.value : null,
                newValue: latestHistory.newValue,
                sourceMessageId: latestHistory.sourceMessageId,
                quote: latestHistory.quote,
                proposedBy: latestHistory.proposedBy,
                superseded: latestHistory.superseded,
              }
            : null
        );
        return res.json({ ...result, project: updated });
      }

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
