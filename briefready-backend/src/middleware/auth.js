import crypto from 'node:crypto';
import { AppError } from '../utils/errors.js';
import { DEMO_PROJECT_ID, DEMO_USER_ID } from '../db/seedDemo.js';

export const SESSION_COOKIE = 'br_session';
export const CSRF_COOKIE = 'br_csrf';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isHttpsRequest(req) {
  if (!req) return false;
  if (req.secure) return true;
  const proto = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

function cookieOptions(config, { httpOnly = true, maxAge, req = null } = {}) {
  const isHttps = config.isProd || isHttpsRequest(req);
  const sameSite = config.cookieSameSite || (isHttps ? 'none' : 'lax');
  const secure = isHttps || sameSite === 'none';
  return {
    httpOnly,
    secure,
    sameSite,
    path: '/',
    ...(sameSite === 'none' && secure ? { partitioned: true } : {}),
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

export function extractSessionToken(req) {
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  if (cookieToken && typeof cookieToken === 'string') return cookieToken;

  const authHeader = String(req.headers?.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer) return bearer;
  }
  return '';
}

export function setSessionCookies(res, config, { rawToken, csrfToken, expiresAt }, req = null) {
  const maxAge = Math.max(1000, new Date(expiresAt).getTime() - Date.now());
  res.cookie(SESSION_COOKIE, rawToken, cookieOptions(config, { httpOnly: true, maxAge, req }));
  res.cookie(CSRF_COOKIE, csrfToken, cookieOptions(config, { httpOnly: false, maxAge, req }));
}

export function clearSessionCookies(res, config, req = null) {
  res.clearCookie(SESSION_COOKIE, cookieOptions(config, { httpOnly: true, req }));
  res.clearCookie(CSRF_COOKIE, cookieOptions(config, { httpOnly: false, req }));
}

export function attachSession(authRepo) {
  return async (req, _res, next) => {
    try {
      const token = extractSessionToken(req);
      if (!token) {
        req.user = null;
        req.session = null;
        return next();
      }
      const found = await authRepo.findSession(token);
      req.user = found ? found.user : null;
      req.session = found ? found.session : null;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireAuth(req, _res, next) {
  if (!req.user || !req.session) {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required. Please sign in to continue.'));
  }
  return next();
}

export function isDemoSession(req) {
  return Boolean(req?.user?.id && req.user.id === DEMO_USER_ID);
}

export function requireNonDemo(req, _res, next) {
  if (isDemoSession(req)) {
    return next(
      new AppError(
        403,
        'DEMO_SCOPE_RESTRICTED',
        'Demo visitors share the UrbanCart demo workspace. Create a free account to create or delete separate projects.'
      )
    );
  }
  return next();
}

export function requireDemoProjectScope(getTargetProjectId) {
  return (req, _res, next) => {
    if (!isDemoSession(req)) return next();
    const targetId = typeof getTargetProjectId === 'function' ? getTargetProjectId(req) : '';
    if (targetId !== DEMO_PROJECT_ID) {
      return next(
        new AppError(
          403,
          'DEMO_SCOPE_RESTRICTED',
          'Demo sessions can only modify the dedicated UrbanCart demo project.'
        )
      );
    }
    return next();
  };
}

export function requireCsrf(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (!req.session) return next();

  const headerToken = String(req.headers['x-csrf-token'] || '');
  const expected = String(req.session.csrfToken || '');

  const a = Buffer.from(headerToken, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (!headerToken || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF token.'));
  }
  return next();
}
