import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from '../config/env.js';
import { createDb } from './pool.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

/**
 * Load sorted SQL migration files from `migrations/`.
 */
export async function listMigrationFiles(dir = MIGRATIONS_DIR) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith('.sql'))
    .map((e) => e.name)
    .sort();
}

/**
 * Apply pending non-destructive forward migrations inside per-file transactions.
 * Supports `dryRun: true` as a strictly read-only check that never creates tables or mutates data.
 * Explicitly scopes tracking queries to `public.schema_migrations`.
 */
export async function runMigrations(db, { dir = MIGRATIONS_DIR, dryRun = false } = {}) {
  const files = await listMigrationFiles(dir);
  const tblCheck = await db.query(
    "SELECT 1 AS exists FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'schema_migrations'"
  );
  const hasTrackingTable = tblCheck.rows.length > 0;

  if (dryRun) {
    if (!hasTrackingTable) {
      return { applied: [], pending: files, executed: [] };
    }
    const existing = await db.query('SELECT id FROM public.schema_migrations ORDER BY id ASC');
    const appliedSet = new Set(existing.rows.map((r) => r.id));
    const pending = files.filter((f) => !appliedSet.has(f));
    return { applied: [...appliedSet], pending, executed: [] };
  }

  if (!hasTrackingTable) {
    await db.query(
      'CREATE TABLE public.schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())'
    );
  }

  const existing = await db.query('SELECT id FROM public.schema_migrations ORDER BY id ASC');
  const appliedSet = new Set(existing.rows.map((r) => r.id));
  const pending = files.filter((f) => !appliedSet.has(f));

  const executed = [];
  for (const file of pending) {
    const sql = await fs.readFile(path.join(dir, file), 'utf8');
    await db.withTransaction(async (tx) => {
      await tx.query(sql);
      await tx.query('INSERT INTO public.schema_migrations (id) VALUES ($1)', [file]);
    });
    executed.push(file);
  }

  return { applied: [...appliedSet, ...executed], pending: [], executed };
}

export function describeDbTarget(connectionString) {
  try {
    const parsed = new URL(connectionString);
    return {
      host: parsed.hostname || 'unknown',
      database: parsed.pathname ? parsed.pathname.replace(/^\//, '') : 'default',
    };
  } catch {
    return { host: 'unknown', database: 'unknown' };
  }
}

export function evaluateMigrationGuard({ config, dryRun, confirmProd }) {
  if (!config.hasDatabase) {
    return { allowed: false, reason: 'Error: DATABASE_URL is not configured. Aborting migration.' };
  }
  const target = describeDbTarget(config.databaseUrl);
  const isRemoteTarget =
    /\.(?:render\.com|supabase\.(?:com|co))$/i.test(target.host) || target.host.startsWith('dpg-');

  if ((config.isProd || isRemoteTarget) && !dryRun && !confirmProd) {
    return {
      allowed: false,
      target,
      reason: `Safety block: target host "${target.host}" (${config.nodeEnv}). Review pending migrations with --dry-run first, then pass --confirm-production to apply.`,
    };
  }
  return { allowed: true, target };
}

// CLI execution: `node src/db/migrate.js [--dry-run] [--confirm-production]`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const confirmProd = args.has('--confirm-production');
  const config = getConfig();

  const guard = evaluateMigrationGuard({ config, dryRun, confirmProd });
  if (!guard.allowed) {
    console.error(guard.reason);
    process.exit(1);
  }

  logger.info('migration_target', { host: guard.target.host, database: guard.target.database, dryRun });

  const db = createDb(config);
  try {
    const res = await runMigrations(db, { dryRun });
    if (dryRun) {
      logger.info('migration_dry_run', { applied: res.applied, pending: res.pending });
    } else {
      logger.info('migrations_applied', { executed: res.executed, totalApplied: res.applied.length });
    }
  } catch (err) {
    logger.error('migration_failed', { code: err.code || 'MIGRATION_ERROR', message: err.message });
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
