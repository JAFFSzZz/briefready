import { Router } from 'express';
import { AppError } from '../utils/errors.js';
import { requireAuth, requireCsrf } from '../middleware/auth.js';
import { VALID_SCOPES, VALID_STATUSES, normalizeCategory } from '../validation/schemas.js';

export function createProjectsRouter({ projectRepo }) {
  const router = Router();

  router.use(requireAuth, requireCsrf);

  router.get('/', async (req, res, next) => {
    try {
      const projects = await projectRepo.listByOwner(req.user.id);
      res.json({ projects });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        throw new AppError(400, 'INVALID_REQUEST', 'Project payload must be a JSON object.');
      }
      const project = await projectRepo.createForOwner(req.user.id, body);
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const project = await projectRepo.getByIdForOwner(req.params.id, req.user.id);
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        throw new AppError(400, 'INVALID_REQUEST', 'Patch payload must be a JSON object.');
      }
      const project = await projectRepo.updateMetadataForOwner(req.params.id, req.user.id, {
        name: body.name,
        briefBase: body.briefBase,
        briefOverrides: body.briefOverrides,
        scopeCheck: body.scopeCheck,
      });
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await projectRepo.deleteForOwner(req.params.id, req.user.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/requirements', async (req, res, next) => {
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
          ? b.history
          : [
              {
                event: scope === 'excluded' ? 'excluded' : 'added',
                oldValue: null,
                newValue: String(b.value || ''),
                actor: 'user',
                timestamp: new Date().toISOString(),
              },
            ],
      };
      const project = await projectRepo.addRequirementForOwner(req.params.id, req.user.id, reqData);
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/requirements/:reqId', async (req, res, next) => {
    try {
      const b = req.body;
      if (!b || typeof b !== 'object') {
        throw new AppError(400, 'INVALID_REQUEST', 'Update payload must be a JSON object.');
      }
      if (b.status !== undefined && !VALID_STATUSES.has(b.status)) {
        throw new AppError(400, 'INVALID_REQUEST', `Invalid requirement status "${b.status}".`);
      }
      const project = await projectRepo.updateRequirementManualForOwner(
        req.params.id,
        req.user.id,
        req.params.reqId,
        {
          name: b.name,
          value: b.value,
          status: b.status,
        }
      );
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/proposals/:proposalId/reject', async (req, res, next) => {
    try {
      const project = await projectRepo.rejectProposalForOwner(
        req.params.id,
        req.user.id,
        req.params.proposalId
      );
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/history', async (req, res, next) => {
    try {
      const history = await projectRepo.getHistoryForOwner(req.params.id, req.user.id);
      res.json({ history });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

