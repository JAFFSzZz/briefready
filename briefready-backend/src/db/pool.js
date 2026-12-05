import pg from 'pg';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

const { Pool } = pg;

/**
 * Create a PostgreSQL connection helper (either backed by `pg.Pool` or an injected test pool).
 * Handles unavailable database connections safely without crashing the server.
 */
export function createDb(config, injectedPool = null) {
  let pool = injectedPool;

  if (!pool && config.hasDatabase) {
    pool = new Pool({
      connectionString: config.databaseUrl,
      ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
    });

    pool.on('error', (err) => {
      logger.error('pg_pool_error', { error: err.message });
    });
  }

  function ensurePool() {
    if (!pool) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Database is not configured. Set DATABASE_URL in backend environment variables and apply migrations.'
      );
    }
    return pool;
  }

  async function query(sql, params = []) {
    const activePool = ensurePool();
    try {
      return await activePool.query(sql, params);
    } catch (err) {
      if (err instanceof AppError) throw err;
      // Map Postgres connection/availability errors cleanly without exposing internals
      if (['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', '57P01', '57P03'].includes(err.code)) {
        logger.error('db_connection_failed', { code: err.code });
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database service is currently unavailable.');
      }
      throw err;
    }
  }

  async function withTransaction(fn) {
    const activePool = ensurePool();
    const client = await activePool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn({
        query: (sql, params = []) => client.query(sql, params),
      });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error if connection dropped
      }
      if (err instanceof AppError) throw err;
      if (['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', '57P01', '57P03'].includes(err.code)) {
        logger.error('db_transaction_failed', { code: err.code });
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database service is currently unavailable.');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async function checkHealth() {
    if (!pool) return { configured: false, connected: false };
    try {
      await pool.query('SELECT 1 AS ok');
      return { configured: true, connected: true };
    } catch (err) {
      logger.warn('db_health_check_failed', { code: err.code || 'ERR' });
      return { configured: true, connected: false };
    }
  }

  async function close() {
    if (pool && typeof pool.end === 'function') {
      await pool.end();
    }
  }

  return {
    isConfigured: Boolean(pool),
    query,
    withTransaction,
    checkHealth,
    close,
  };
}

