import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { getConfig } from './config/env.js';
import { createDb } from './db/pool.js';
import { createAuthRepo } from './repositories/authRepo.js';
import { createProjectRepo } from './repositories/projectRepo.js';
import { attachSession } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createProjectsRouter } from './routes/projects.js';
import { createApiRouter } from './routes/api.js';
import { AppError } from './utils/errors.js';
import { logger } from './utils/logger.js';

export function createApp({ configOverrides = {}, pool = null, llmCall, clientFactory } = {}) {
  const config = getConfig(configOverrides);
  const db = createDb(config, pool);
  const authRepo = createAuthRepo(db, config);
  const projectRepo = createProjectRepo(db);

  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  const allowAll = config.corsOrigins.includes('*');
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || allowAll || config.corsOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(new AppError(403, 'CORS_FORBIDDEN', `Origin ${origin} is not allowed by CORS policy.`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(attachSession(authRepo));

  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      logger.info('http_request', {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  app.get('/health', async (_req, res) => {
    const database = await db.checkHealth();
    res.json({
      ok: true,
      service: 'breifley-backend',
      environment: config.nodeEnv,
      provider: config.provider,
      model: config.model,
      aiConfigured: config.hasApiKey,
      mockMode: config.mockMode,
      database,
    });
  });

  app.use('/api/auth', createAuthRouter({ authRepo, config, db }));
  app.use('/api/projects', createProjectsRouter({ projectRepo, db, config }));
  app.use('/api', createApiRouter({ config, db, projectRepo, llmCall, clientFactory }));

  app.use((_req, res) => {
    res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Endpoint not found.' });
  });

  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ ok: false, code: 'INVALID_JSON', error: 'Malformed JSON request body.' });
    }
    const status = err instanceof AppError ? err.status : 500;
    const code = err instanceof AppError ? err.code : 'INTERNAL_ERROR';
    const message =
      status >= 500 && config.isProd && !(err instanceof AppError)
        ? 'An unexpected internal server error occurred.'
        : err.message || 'Request failed.';

    logger.error('request_error', { status, code, error: err.message });
    return res.status(status).json({ ok: false, code, error: message });
  });

  return { app, config, db };
}
