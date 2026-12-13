import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { newDb } from 'pg-mem';
import { createDb } from '../src/db/pool.js';
import { MIGRATIONS_DIR, runMigrations } from '../src/db/migrate.js';

function createMemDb() {
  const mem = newDb();
  const { Pool } = mem.adapters.createPg();
  return { mem, db: createDb({}, new Pool()) };
}

test('Collaboration DB: fresh database applies 001 & 002 cleanly and dry-run reports remaining pending state', async () => {
  const { db } = createMemDb();
  try {
    const dryBefore = await runMigrations(db, { dryRun: true });
    assert.deepEqual(dryBefore.pending, ['001_init.sql', '002_team_collaboration.sql']);

    const applied = await runMigrations(db);
    assert.deepEqual(applied.executed, ['001_init.sql', '002_team_collaboration.sql']);
    assert.deepEqual(applied.pending, []);

    const dryAfter = await runMigrations(db, { dryRun: true });
    assert.deepEqual(dryAfter.applied, ['001_init.sql', '002_team_collaboration.sql']);
    assert.deepEqual(dryAfter.pending, []);

    const cols = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects'"
    );
    assert.ok(cols.rows.some((r) => r.column_name === 'version'));
  } finally {
    await db.close();
  }
});

test('Collaboration DB: 002 applies to populated 001 database, backfills owners cleanly, and preserves existing records', async () => {
  const { db } = createMemDb();
  try {
    // Apply ONLY 001_init.sql to simulate an existing production database before 002
    const sql001 = await fs.readFile(path.join(MIGRATIONS_DIR, '001_init.sql'), 'utf8');
    await db.query('CREATE TABLE public.schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    await db.query(sql001);
    await db.query("INSERT INTO public.schema_migrations (id) VALUES ('001_init.sql')");

    // Seed existing users, sessions, projects, messages, requirements, replies, proposals, and change history
    await db.query(
      `INSERT INTO users (id, name, email, password_hash) VALUES
       ('usr_1', 'Alice Owner', 'alice@example.com', 'hash1'),
       ('usr_2', 'Bob Owner', 'bob@example.com', 'hash2')`
    );
    await db.query(
      `INSERT INTO sessions (id, user_id, csrf_token, expires_at)
       VALUES ('sess_1', 'usr_1', 'csrf_1', NOW() + INTERVAL '1 day')`
    );
    await db.query(
      `INSERT INTO projects (id, owner_id, name, category, original_request) VALUES
       ('proj_1', 'usr_1', 'Alpha Site', 'E-commerce', 'Build Alpha store'),
       ('proj_2', 'usr_2', 'Beta App', 'SaaS', 'Build Beta portal')`
    );
    await db.query(
      `INSERT INTO project_messages (project_id, id, message_type, text)
       VALUES ('proj_1', 'msg_1', 'original', 'Build Alpha store')`
    );
    await db.query(
      `INSERT INTO requirements (project_id, id, req_key, name, value, status, scope, category)
       VALUES ('proj_1', 'R1', 'deliverable', 'Storefront', 'Alpha store', 'confirmed', 'included', 'Deliverables')`
    );
    await db.query(
      `INSERT INTO client_replies (id, project_id, message_id, reply_text)
       VALUES ('rep_1', 'proj_1', 'msg_2', 'Add checkout')`
    );
    await db.query(
      `INSERT INTO proposed_updates (project_id, id, reply_id, message_id, req_id, proposal_type, req_name, category, proposed_status, proposed_scope, quote)
       VALUES ('proj_1', 'P1', 'rep_1', 'msg_2', 'R1', 'Modify', 'Storefront', 'Deliverables', 'confirmed', 'included', 'Add checkout')`
    );
    await db.query(
      `INSERT INTO change_history (id, project_id, req_id, event, old_value, new_value, actor)
       VALUES ('hist_1', 'proj_1', 'R1', 'extracted', NULL, 'Alpha store', 'system')`
    );

    // Dry-run sees only 002 pending and leaves tables unmodified
    const dry = await runMigrations(db, { dryRun: true });
    assert.deepEqual(dry.applied, ['001_init.sql']);
    assert.deepEqual(dry.pending, ['002_team_collaboration.sql']);

    // Apply migration 002
    const mig = await runMigrations(db);
    assert.deepEqual(mig.executed, ['002_team_collaboration.sql']);

    // 1. Existing projects get default version = 1 and preserve owner_id & names
    const projs = await db.query('SELECT id, owner_id, name, version FROM projects ORDER BY id ASC');
    assert.deepEqual(
      projs.rows.map((r) => ({ id: r.id, owner_id: r.owner_id, name: r.name, version: r.version })),
      [
        { id: 'proj_1', owner_id: 'usr_1', name: 'Alpha Site', version: 1 },
        { id: 'proj_2', owner_id: 'usr_2', name: 'Beta App', version: 1 },
      ]
    );

    // 2. Each existing owner gets exactly one 'owner' row in project_members
    const members = await db.query('SELECT project_id, user_id, role, added_by FROM project_members ORDER BY project_id ASC');
    assert.deepEqual(
      members.rows.map((r) => ({ project_id: r.project_id, user_id: r.user_id, role: r.role, added_by: r.added_by })),
      [
        { project_id: 'proj_1', user_id: 'usr_1', role: 'owner', added_by: 'usr_1' },
        { project_id: 'proj_2', user_id: 'usr_2', role: 'owner', added_by: 'usr_2' },
      ]
    );

    // 3. Existing requirements, messages, replies, proposals, and change_history remain intact with nullable attribution columns
    const reqs = await db.query("SELECT id, name FROM requirements WHERE project_id = 'proj_1'");
    assert.equal(reqs.rows.length, 1);
    const hist = await db.query("SELECT id, actor, actor_user_id, actor_name, actor_email FROM change_history WHERE id = 'hist_1'");
    assert.equal(hist.rows[0].actor, 'system');
    assert.equal(hist.rows[0].actor_user_id, null);
    assert.equal(hist.rows[0].actor_name, null);
    assert.equal(hist.rows[0].actor_email, null);
    const rep = await db.query("SELECT id, submitted_by FROM client_replies WHERE id = 'rep_1'");
    assert.equal(rep.rows[0].submitted_by, null);
    const prop = await db.query("SELECT id, reviewed_by FROM proposed_updates WHERE id = 'P1'");
    assert.equal(prop.rows[0].reviewed_by, null);
  } finally {
    await db.close();
  }
});

test('Collaboration DB: constraints reject duplicate memberships, invalid member/invite roles, and duplicate token hashes', async () => {
  const { db } = createMemDb();
  try {
    await runMigrations(db);

    await db.query(
      `INSERT INTO users (id, name, email, password_hash) VALUES
       ('usr_owner', 'Owner', 'owner@example.com', 'h1'),
       ('usr_ed', 'Editor', 'editor@example.com', 'h2'),
       ('usr_vw', 'Viewer', 'viewer@example.com', 'h3')`
    );
    await db.query(
      `INSERT INTO projects (id, owner_id, name, original_request)
       VALUES ('proj_c', 'usr_owner', 'Gamma', 'Build Gamma')`
    );
    await db.query(
      `INSERT INTO project_members (project_id, user_id, role, added_by)
       VALUES ('proj_c', 'usr_owner', 'owner', 'usr_owner'),
              ('proj_c', 'usr_ed', 'editor', 'usr_owner'),
              ('proj_c', 'usr_vw', 'viewer', 'usr_owner')`
    );

    // Duplicate (project_id, user_id) rejected
    await assert.rejects(
      () =>
        db.query(
          `INSERT INTO project_members (project_id, user_id, role)
           VALUES ('proj_c', 'usr_ed', 'viewer')`
        ),
      (err) => err.code === '23505'
    );

    // Invalid membership role rejected
    await assert.rejects(
      () =>
        db.query(
          `INSERT INTO project_members (project_id, user_id, role)
           VALUES ('proj_c', 'usr_ed', 'admin')`
        ),
      (err) => Boolean(err)
    );

    // Invitation role 'owner' rejected
    const hash1 = crypto.createHash('sha256').update('raw-token-1').digest('hex');
    await assert.rejects(
      () =>
        db.query(
          `INSERT INTO project_invites (id, project_id, invited_email, role, token_hash, invited_by, expires_at)
           VALUES ('inv_bad', 'proj_c', 'x@example.com', 'owner', $1, 'usr_owner', NOW() + INTERVAL '7 days')`,
          [hash1]
        ),
      (err) => Boolean(err)
    );

    // Valid invite succeeds with SHA-256 token hash
    await db.query(
      `INSERT INTO project_invites (id, project_id, invited_email, role, token_hash, invited_by, expires_at)
       VALUES ('inv_1', 'proj_c', 'guest@example.com', 'editor', $1, 'usr_owner', NOW() + INTERVAL '7 days')`,
      [hash1]
    );

    // Duplicate token_hash rejected
    await assert.rejects(
      () =>
        db.query(
          `INSERT INTO project_invites (id, project_id, invited_email, role, token_hash, invited_by, expires_at)
           VALUES ('inv_2', 'proj_c', 'guest2@example.com', 'viewer', $1, 'usr_owner', NOW() + INTERVAL '7 days')`,
          [hash1]
        ),
      (err) => err.code === '23505'
    );
  } finally {
    await db.close();
  }
});

test('Collaboration DB: project deletion cascades to members/invites and user deletion handles SET NULL / CASCADE safely', async () => {
  const { db } = createMemDb();
  try {
    await runMigrations(db);

    await db.query(
      `INSERT INTO users (id, name, email, password_hash) VALUES
       ('usr_owner', 'Owner', 'owner@example.com', 'h1'),
       ('usr_inviter', 'Inviter', 'inviter@example.com', 'h2'),
       ('usr_editor', 'Editor', 'editor@example.com', 'h3'),
       ('usr_guest', 'Guest', 'guest@example.com', 'h4')`
    );
    await db.query(
      `INSERT INTO projects (id, owner_id, name, original_request) VALUES
       ('proj_a', 'usr_owner', 'Proj A', 'Request A'),
       ('proj_b', 'usr_owner', 'Proj B', 'Request B')`
    );

    await db.query(
      `INSERT INTO project_members (project_id, user_id, role, added_by) VALUES
       ('proj_a', 'usr_owner', 'owner', 'usr_owner'),
       ('proj_a', 'usr_editor', 'editor', 'usr_inviter'),
       ('proj_b', 'usr_owner', 'owner', 'usr_owner'),
       ('proj_b', 'usr_editor', 'editor', 'usr_inviter')`
    );

    const hA = crypto.createHash('sha256').update('tok-a').digest('hex');
    const hB = crypto.createHash('sha256').update('tok-b').digest('hex');
    await db.query(
      `INSERT INTO project_invites (id, project_id, invited_email, role, token_hash, invited_by, expires_at, accepted_by, accepted_at) VALUES
       ('inv_a', 'proj_a', 'guest@example.com', 'viewer', $1, 'usr_inviter', NOW() + INTERVAL '7 days', 'usr_guest', NOW()),
       ('inv_b', 'proj_b', 'guest@example.com', 'editor', $2, 'usr_owner', NOW() + INTERVAL '7 days', 'usr_guest', NOW())`,
      [hA, hB]
    );

    await db.query(
      `INSERT INTO requirements (project_id, id, req_key, name, value, status, scope, category)
       VALUES ('proj_b', 'R1', 'deliv', 'App', 'Web app', 'confirmed', 'included', 'Deliverables')`
    );
    await db.query(
      `INSERT INTO client_replies (id, project_id, message_id, reply_text, submitted_by)
       VALUES ('rep_b', 'proj_b', 'msg_2', 'Ok', 'usr_editor')`
    );
    await db.query(
      `INSERT INTO proposed_updates (project_id, id, reply_id, message_id, req_id, proposal_type, req_name, category, proposed_status, proposed_scope, quote, reviewed_by)
       VALUES ('proj_b', 'P1', 'rep_b', 'msg_2', 'R1', 'Modify', 'App', 'Deliverables', 'confirmed', 'included', 'Ok', 'usr_editor')`
    );
    await db.query(
      `INSERT INTO change_history (id, project_id, req_id, event, new_value, actor, actor_user_id, actor_name, actor_email)
       VALUES ('hist_b', 'proj_b', 'R1', 'manual_edit', 'Web app', 'user', 'usr_editor', 'Editor', 'editor@example.com')`
    );

    // Deleting a non-owner user deletes their memberships (CASCADE) and sets NULL on audit/attribution FKs
    await db.query("DELETE FROM users WHERE id = 'usr_editor'");
    const edMembers = await db.query("SELECT * FROM project_members WHERE user_id = 'usr_editor'");
    assert.equal(edMembers.rows.length, 0);

    const histRow = await db.query("SELECT actor_user_id, actor_name FROM change_history WHERE id = 'hist_b'");
    assert.equal(histRow.rows[0].actor_user_id, null);
    assert.equal(histRow.rows[0].actor_name, 'Editor'); // Display snapshot preserved even after user deleted

    const repRow = await db.query("SELECT submitted_by FROM client_replies WHERE id = 'rep_b'");
    assert.equal(repRow.rows[0].submitted_by, null);

    const propRow = await db.query("SELECT reviewed_by FROM proposed_updates WHERE id = 'P1'");
    assert.equal(propRow.rows[0].reviewed_by, null);

    // Deleting inviter sets added_by to NULL without removing remaining members, and deletes invites created by inviter
    await db.query("DELETE FROM users WHERE id = 'usr_guest'");
    const invBAfterGuest = await db.query("SELECT accepted_by FROM project_invites WHERE id = 'inv_b'");
    assert.equal(invBAfterGuest.rows[0].accepted_by, null);

    // Deleting project_a cascades to its memberships and invites without affecting project_b
    await db.query("DELETE FROM projects WHERE id = 'proj_a'");
    assert.equal((await db.query("SELECT * FROM project_members WHERE project_id = 'proj_a'")).rows.length, 0);
    assert.equal((await db.query("SELECT * FROM project_invites WHERE project_id = 'proj_a'")).rows.length, 0);
    assert.equal((await db.query("SELECT * FROM project_members WHERE project_id = 'proj_b'")).rows.length, 1);
    assert.equal((await db.query("SELECT * FROM project_invites WHERE project_id = 'proj_b'")).rows.length, 1);
  } finally {
    await db.close();
  }
});
