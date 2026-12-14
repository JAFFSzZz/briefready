import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AppError } from '../utils/errors.js';
import { DEMO_PROJECT_ID, DEMO_USER_ID, resetDemoProject } from '../db/seedDemo.js';
import {
  requireAuth,
  requireCsrf,
  requireDemoProjectScope,
  requireNonDemo,
} from '../middleware/auth.js';
import { VALID_SCOPES, VALID_STATUSES, normalizeCategory } from '../validation/schemas.js';

function getExpectedVersion(req) {
  if (req.body?.expectedVersion !== undefined) return req.body.expectedVersion;
  if (req.body?.version !== undefined) return req.body.version;
  if (req.headers?.['if-match'] !== undefined) return req.headers['if-match'];
  if (req.query?.version !== undefined) return req.query.version;
  return undefined;
}

export function createProjectsRouter({ projectRepo, db = null, config = null, resetDemo = resetDemoProject }) {
  const router = Router();
  const demoResetLimiter = rateLimit({
    windowMs: config?.demoAiRateLimitWindowMs || 15 * 60 * 1000,
    max: config?.demoResetRateLimitMax || 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many demo reset requests. Please wait a moment and try again.',
      });
    },
  });

  router.use(requireAuth, requireCsrf);

  router.get('/', async (req, res, next) => {
    try {
      const projects = await projectRepo.listForUser(req.user.id);
      res.json({ projects });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireNonDemo, async (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        throw new AppError(400, 'INVALID_REQUEST', 'Project payload must be a JSON object.');
      }
      const project = await projectRepo.createForOwner(req.user, body);
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const project = await projectRepo.getByIdForUser(req.params.id, req.user.id, 'viewer');
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireDemoProjectScope((req) => req.params.id), async (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        throw new AppError(400, 'INVALID_REQUEST', 'Patch payload must be a JSON object.');
      }
      const project = await projectRepo.updateMetadataForUser(req.params.id, req.user, {
        name: body.name,
        briefBase: body.briefBase,
        briefOverrides: body.briefOverrides,
        scopeCheck: body.scopeCheck,
        expectedVersion: getExpectedVersion(req),
      });
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireNonDemo, async (req, res, next) => {
    try {
      await projectRepo.deleteForUser(req.params.id, req.user, getExpectedVersion(req));
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/requirements', requireDemoProjectScope((req) => req.params.id), async (req, res, next) => {
    try {
      const b = req.body;
      if (!b || typeof b !== 'object' || !String(b.name || '').trim()) {
        throw new AppError(400, 'INVALID_REQUEST', 'Requirement name is required.');
      }
      const status = VALID_STATUSES.has(b.status) ? b.status : 'confirmed';
      const scope = VALID_SCOPES.has(b.scope) ? b.scope : 'excluded';
      const reqData = {
        id: b.id,
        key: b.key || `manual:${Date.now()}`,
        name: String(b.name).trim().slice(0, 200),
        value: String(b.value || '').trim(),
        status,
        scope,
        lifecycleStatus: scope === 'excluded' ? 'rejected' : status,
        category: normalizeCategory(b.category || 'Scope Exclusions'),
        priority: b.priority || 'medium',
        evidence: Array.isArray(b.evidence) ? b.evidence : [],
        explanation: String(b.explanation || 'Manually added clause confirmed with the client.'),
        question: b.question || null,
        history: Array.isArray(b.history)
          ? b.history.map((h) => ({
              ...h,
              actor: h.actor || 'user',
              actorUserId: req.user.id,
              actorName: req.user.name,
              actorEmail: req.user.email,
            }))
          : [
              {
                event: scope === 'excluded' ? 'excluded' : 'added',
                oldValue: null,
                newValue: String(b.value || ''),
                actor: 'user',
                actorUserId: req.user.id,
                actorName: req.user.name,
                actorEmail: req.user.email,
                timestamp: new Date().toISOString(),
              },
            ],
      };
      const project = await projectRepo.addRequirementForUser(
        req.params.id,
        req.user,
        reqData,
        getExpectedVersion(req)
      );
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/requirements/:reqId', requireDemoProjectScope((req) => req.params.id), async (req, res, next) => {
    try {
      const b = req.body;
      if (!b || typeof b !== 'object') {
        throw new AppError(400, 'INVALID_REQUEST', 'Update payload must be a JSON object.');
      }
      if (b.status !== undefined && !VALID_STATUSES.has(b.status)) {
        throw new AppError(400, 'INVALID_REQUEST', `Invalid requirement status "${b.status}".`);
      }
      const project = await projectRepo.updateRequirementManualForUser(
        req.params.id,
        req.user,
        req.params.reqId,
        {
          name: b.name,
          value: b.value,
          status: b.status,
        },
        getExpectedVersion(req)
      );
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/proposals/:proposalId/reject', requireDemoProjectScope((req) => req.params.id), async (req, res, next) => {
    try {
      const project = await projectRepo.rejectProposalForUser(
        req.params.id,
        req.user,
        req.params.proposalId,
        getExpectedVersion(req)
      );
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reset', demoResetLimiter, async (req, res, next) => {
    try {
      if (req.user?.id !== DEMO_USER_ID || req.params.id !== DEMO_PROJECT_ID) {
        throw new AppError(
          403,
          'DEMO_RESET_FORBIDDEN',
          'Reset is permitted only for the dedicated shared demo workspace.'
        );
      }
      if (req.body?.confirm !== true) {
        throw new AppError(400, 'CONFIRMATION_REQUIRED', 'Explicit confirmation is required to reset demo data.');
      }
      await resetDemo(db);
      const project = await projectRepo.getByIdForUser(DEMO_PROJECT_ID, req.user.id, 'owner');
      res.json({ ok: true, project });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/history', async (req, res, next) => {
    try {
      const history = await projectRepo.getHistoryForUser(req.params.id, req.user);
      res.json({ history });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

