import crypto from 'node:crypto';
import argon2 from 'argon2';
import { AppError } from '../utils/errors.js';
import { DEMO_OWNER_EMAIL, DEMO_USER_EMAIL, DEMO_USER_ID } from '../db/seedDemo.js';

export function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function getInitials(name, email) {
  const src = (name || email || 'BR').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export function sanitizeUser(row) {
  if (!row) return null;
  const isDemo = row.id === DEMO_USER_ID;
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    email: row.email,
    initials: getInitials(row.name, row.email),
    isDemo,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createAuthRepo(db, config) {
  async function hashPassword(password) {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async function verifyPassword(hash, password) {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async function createUser({ name, role, email, password }) {
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail === DEMO_USER_EMAIL || normalizedEmail === DEMO_OWNER_EMAIL) {
      throw new AppError(409, 'RESERVED_EMAIL', 'This email address is reserved by the system.');
    }
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const id = `usr_${crypto.randomUUID()}`;
    const passwordHash = await hashPassword(password);
    const cleanRole = (role || 'Product & Freelance Studio').trim().slice(0, 100);

    try {
      const res = await db.query(
        `INSERT INTO users (id, name, role, email, password_hash)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, role, email, created_at, updated_at`,
        [id, name.trim(), cleanRole, normalizedEmail, passwordHash]
      );
      return sanitizeUser(res.rows[0]);
    } catch (err) {
      if (err.code === '23505') {
        throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }
      throw err;
    }
  }

  async function authenticateUser({ email, password }) {
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail === DEMO_USER_EMAIL || normalizedEmail === DEMO_OWNER_EMAIL) {
      await hashPassword(password).catch(() => {});
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const res = await db.query(
      'SELECT id, name, role, email, password_hash, created_at, updated_at FROM users WHERE email = $1',
      [normalizedEmail]
    );
    const userRow = res.rows[0];
    if (!userRow) {
      // Run dummy verify to mitigate timing side-channels
      await hashPassword(password).catch(() => {});
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const ok = await verifyPassword(userRow.password_hash, password);
    if (!ok) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    return sanitizeUser(userRow);
  }

  async function findUserById(userId) {
    const res = await db.query(
      'SELECT id, name, role, email, created_at, updated_at FROM users WHERE id = $1',
      [userId]
    );
    return sanitizeUser(res.rows[0]);
  }

  async function createSession(userId, { ttlHours } = {}) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const sessionId = hashSessionToken(rawToken);
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const hours = Number(ttlHours) > 0 ? Number(ttlHours) : config.sessionTtlHours;
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

    await db.query(
      'INSERT INTO sessions (id, user_id, csrf_token, expires_at) VALUES ($1, $2, $3, $4)',
      [sessionId, userId, csrfToken, expiresAt]
    );

    return { rawToken, csrfToken, expiresAt };
  }

  async function findSession(rawToken) {
    if (!rawToken || typeof rawToken !== 'string') return null;
    const sessionId = hashSessionToken(rawToken);
    const res = await db.query(
      `SELECT s.id AS session_id, s.csrf_token, s.expires_at,
              u.id, u.name, u.role, u.email, u.created_at, u.updated_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1`,
      [sessionId]
    );
    const row = res.rows[0];
    if (!row) return null;

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await db.query('DELETE FROM sessions WHERE id = $1', [sessionId]).catch(() => {});
      return null;
    }

    return {
      session: {
        id: row.session_id,
        csrfToken: row.csrf_token,
        expiresAt: row.expires_at,
      },
      user: sanitizeUser(row),
    };
  }

  async function deleteSession(rawToken) {
    if (!rawToken) return;
    const sessionId = hashSessionToken(rawToken);
    await db.query('DELETE FROM sessions WHERE id = $1', [sessionId]);
  }

  async function cleanupExpiredSessions({ limit = 100 } = {}) {
    const boundedLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)));
    const now = new Date();
    const res = await db.query(
      `DELETE FROM sessions
       WHERE id IN (
         SELECT id FROM sessions
         WHERE expires_at <= $1
         ORDER BY expires_at ASC
         LIMIT $2
       )`,
      [now, boundedLimit]
    );
    return res.rowCount || 0;
  }

  return {
    createUser,
    authenticateUser,
    findUserById,
    createSession,
    findSession,
    deleteSession,
    cleanupExpiredSessions,
  };
}

