import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AppError } from '../utils/errors.js';
import { DEMO_PROJECT_ID, DEMO_USER_ID, seedDemoProject } from '../db/seedDemo.js';
import {
  clearSessionCookies,
  extractSessionToken,
  requireCsrf,
  setSessionCookies,
} from '../middleware/auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateRegisterInput(body) {
  if (!body || typeof body !== 'object') {
    throw new AppError(400, 'INVALID_REQUEST', 'Request body must be a JSON object.');
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const role = typeof body.role === 'string' ? body.role.trim() : '';

  if (name.length < 2 || name.length > 100) {
    throw new AppError(400, 'INVALID_REQUEST', 'Name must be between 2 and 100 characters.');
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new AppError(400, 'INVALID_REQUEST', 'Please provide a valid email address.');
  }
  if (password.length < 8 || password.length > 128) {
    throw new AppError(400, 'INVALID_REQUEST', 'Password must be between 8 and 128 characters.');
  }
  return { name, role, email, password };
}

function validateLoginInput(body) {
  if (!body || typeof body !== 'object') {
    throw new AppError(400, 'INVALID_REQUEST', 'Request body must be a JSON object.');
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!EMAIL_RE.test(email) || !password || password.length > 128) {
    throw new AppError(400, 'INVALID_REQUEST', 'Valid email and password are required.');
  }
  return { email, password };
}

export function createAuthRouter({ authRepo, config, db = null, seedDemo = seedDemoProject }) {
  const router = Router();

  const authLimiter = rateLimit({
    windowMs: config.authRateLimitWindowMs,
    max: config.authRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many authentication attempts. Please try again later.',
      });
    },
  });

  const demoLimiter = rateLimit({
    windowMs: config.demoRateLimitWindowMs,
    max: config.demoRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many demo session requests. Please try again in a few minutes.',
      });
    },
  });

  router.get('/me', (req, res) => {
    if (!req.user || !req.session) {
      return res.json({ user: null, csrfToken: null });
    }
    return res.json({
      user: req.user,
      csrfToken: req.session.csrfToken,
    });
  });

  router.post('/register', authLimiter, async (req, res, next) => {
    try {
      const input = validateRegisterInput(req.body);
      const user = await authRepo.createUser(input);
      const session = await authRepo.createSession(user.id);
      setSessionCookies(res, config, session, req);
      res.status(201).json({ user, csrfToken: session.csrfToken, sessionToken: session.rawToken });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authLimiter, async (req, res, next) => {
    try {
      const input = validateLoginInput(req.body);
      const user = await authRepo.authenticateUser(input);
      const session = await authRepo.createSession(user.id);
      setSessionCookies(res, config, session, req);
      res.json({ user, csrfToken: session.csrfToken, sessionToken: session.rawToken });
    } catch (err) {
      next(err);
    }
  });

  router.post('/demo', demoLimiter, requireCsrf, async (req, res, next) => {
    try {
      await seedDemo(db);
      const user = await authRepo.findUserById(DEMO_USER_ID);
      if (!user) {
        throw new AppError(500, 'DEMO_UNAVAILABLE', 'Demo user could not be initialized.');
      }
      await authRepo.cleanupExpiredSessions({ limit: 100 });
      const session = await authRepo.createSession(user.id, {
        ttlHours: config.demoSessionTtlHours,
      });
      setSessionCookies(res, config, session, req);
      res.json({
        user,
        csrfToken: session.csrfToken,
        sessionToken: session.rawToken,
        demoProjectId: DEMO_PROJECT_ID,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireCsrf, async (req, res, next) => {
    try {
      const token = extractSessionToken(req);
      if (token) {
        await authRepo.deleteSession(token);
      }
      clearSessionCookies(res, config, req);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

