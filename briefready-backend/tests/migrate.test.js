import test from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from 'pg-mem';
import { createDb } from '../src/db/pool.js';
import { getConfig } from '../src/config/env.js';
import { evaluateMigrationGuard, listMigrationFiles, runMigrations } from '../src/db/migrate.js';

function createMemDb() {
  const mem = newDb();
  const { Pool } = mem.adapters.createPg();
  return { mem, db: createDb({}, new Pool()) };
}

test('Migrations: dry-run on fresh DB is strictly read-only and reports all migrations pending', async () => {
  const { db } = createMemDb();
  try {
    const expectedFiles = await listMigrationFiles();
    assert.deepEqual(expectedFiles, ['001_init.sql', '002_team_collaboration.sql']);

    const res = await runMigrations(db, { dryRun: true });
    assert.deepEqual(res.applied, []);
    assert.deepEqual(res.executed, []);
    assert.deepEqual(res.pending, expectedFiles);

    // Verify public.schema_migrations was NOT created during dry-run
    const tblCheck = await db.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
    );
    assert.equal(tblCheck.rows.length, 0);
  } finally {
    await db.close();
  }
});

test('Migrations: checks only public.schema_migrations and ignores auth/realtime schemas (Supabase)', async () => {
  const { mem, db } = createMemDb();
  try {
    // Simulate Supabase internal schemas with their own schema_migrations tables
    mem.public.none('CREATE SCHEMA auth');
    mem.public.none('CREATE TABLE auth.schema_migrations (version TEXT PRIMARY KEY)');
    mem.public.none("INSERT INTO auth.schema_migrations (version) VALUES ('20221208132122')");

    mem.public.none('CREATE SCHEMA realtime');
    mem.public.none('CREATE TABLE realtime.schema_migrations (version BIGINT PRIMARY KEY)');
    mem.public.none('INSERT INTO realtime.schema_migrations (version) VALUES (20211116024918)');

    // pg-mem's built-in information_schema.tables hardcodes table_schema='public' for all schemas.
    // Wrap db.query so information_schema.tables accurately reflects Postgres schema filtering while
    // all DDL/DML queries still execute directly against pg-mem.
    let publicTrackingCreated = false;
    const executedSql = [];
    const schemaAwareDb = {
      async query(sql, params = []) {
        executedSql.push(sql);
        if (/information_schema\.tables/i.test(sql) && /schema_migrations/i.test(sql)) {
          const allTables = [
            { table_schema: 'auth', table_name: 'schema_migrations' },
            { table_schema: 'realtime', table_name: 'schema_migrations' },
            ...(publicTrackingCreated ? [{ table_schema: 'public', table_name: 'schema_migrations' }] : []),
          ];
          const filtersPublic = /table_schema\s*=\s*'public'/i.test(sql);
          const rows = filtersPublic ? allTables.filter((t) => t.table_schema === 'public') : allTables;
          return { rows };
        }
        const res = await db.query(sql, params);
        if (/CREATE\s+TABLE\s+public\.schema_migrations\b/i.test(sql)) {
          publicTrackingCreated = true;
        }
        return res;
      },
      withTransaction(fn) {
        return db.withTransaction(async (tx) =>
          fn({
            query(sql, params = []) {
              executedSql.push(sql);
              return tx.query(sql, params);
            },
          })
        );
      },
      close() {
        return db.close();
      },
    };

    // 1. Dry-run must check only public.schema_migrations, ignore auth/realtime, and not create any table
    const dry1 = await runMigrations(schemaAwareDb, { dryRun: true });
    assert.deepEqual(dry1.applied, []);
    assert.deepEqual(dry1.pending, ['001_init.sql', '002_team_collaboration.sql']);
    assert.deepEqual(dry1.executed, []);
    assert.equal(publicTrackingCreated, false);
    assert.ok(executedSql.some((s) => /table_schema\s*=\s*'public'/i.test(s)));

    // 2. Apply creates public.schema_migrations and records all migrations explicitly in public.schema_migrations
    const applied = await runMigrations(schemaAwareDb, { dryRun: false });
    assert.deepEqual(applied.executed, ['001_init.sql', '002_team_collaboration.sql']);
    assert.deepEqual(applied.pending, []);
    assert.deepEqual(applied.applied, ['001_init.sql', '002_team_collaboration.sql']);
    assert.equal(publicTrackingCreated, true);
    assert.ok(executedSql.some((s) => /CREATE\s+TABLE\s+public\.schema_migrations\b/i.test(s)));
    assert.ok(executedSql.some((s) => /SELECT\s+id\s+FROM\s+public\.schema_migrations\b/i.test(s)));
    assert.ok(executedSql.some((s) => /INSERT\s+INTO\s+public\.schema_migrations\b/i.test(s)));

    const publicMigRows = await db.query('SELECT id FROM public.schema_migrations ORDER BY id ASC');
    assert.deepEqual(
      publicMigRows.rows.map((r) => r.id),
      ['001_init.sql', '002_team_collaboration.sql']
    );

    // auth & realtime tables remain completely untouched
    const authRows = await db.query('SELECT version FROM auth.schema_migrations');
    assert.equal(authRows.rows.length, 1);
    const realtimeRows = await db.query('SELECT version FROM realtime.schema_migrations');
    assert.equal(realtimeRows.rows.length, 1);

    // 3. Subsequent dry-run sees all migrations as applied and pending empty
    const dry2 = await runMigrations(schemaAwareDb, { dryRun: true });
    assert.deepEqual(dry2.applied, ['001_init.sql', '002_team_collaboration.sql']);
    assert.deepEqual(dry2.pending, []);
    assert.deepEqual(dry2.executed, []);
  } finally {
    await db.close();
  }
});

test('Migrations: production safety guard blocks apply without --confirm-production but permits --dry-run', () => {
  const prodConfig = getConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://postgres:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
  });

  const blocked = evaluateMigrationGuard({ config: prodConfig, dryRun: false, confirmProd: false });
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason, /--confirm-production/);

  const allowedDry = evaluateMigrationGuard({ config: prodConfig, dryRun: true, confirmProd: false });
  assert.equal(allowedDry.allowed, true);

  const allowedConfirmed = evaluateMigrationGuard({ config: prodConfig, dryRun: false, confirmProd: true });
  assert.equal(allowedConfirmed.allowed, true);

  // Even in development, remote Supabase host requires --confirm-production for apply
  const devRemoteConfig = getConfig({
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://postgres:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
  });
  const remoteBlocked = evaluateMigrationGuard({ config: devRemoteConfig, dryRun: false, confirmProd: false });
  assert.equal(remoteBlocked.allowed, false);
});
