-- BREIFLEY PostgreSQL Schema — Migration 002 (Non-destructive, forward-only)
-- Team Collaboration Foundation: versioning, memberships, invitations, and audit attribution.

-- 1. Optimistic concurrency version on projects
ALTER TABLE projects ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

-- 2. Project membership table (preserves existing projects.owner_id)
CREATE TABLE IF NOT EXISTS project_members (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members(user_id, project_id);

-- Backfill every existing project owner as 'owner' idempotently
INSERT INTO project_members (project_id, user_id, role, added_by, created_at, updated_at)
SELECT id, owner_id, 'owner', owner_id, created_at, updated_at
FROM projects
ON CONFLICT (project_id, user_id) DO NOTHING;

-- 3. Project invitations (only SHA-256 token hashes are stored; never raw tokens)
CREATE TABLE IF NOT EXISTS project_invites (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_invites_project ON project_invites(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_invites_email ON project_invites(invited_email);

-- Note: Duplicate active pending invites for (project_id, normalized invited_email) are enforced
-- transactionally in the collaboration repository layer rather than via a partial unique index
-- (`WHERE accepted_at IS NULL AND revoked_at IS NULL`), because pg-mem ignores/rejects partial
-- index predicates in-memory.

-- 4. Audit attribution columns (nullable, non-destructive, preserve all existing records)
ALTER TABLE change_history ADD COLUMN IF NOT EXISTS actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE change_history ADD COLUMN IF NOT EXISTS actor_name TEXT;
ALTER TABLE change_history ADD COLUMN IF NOT EXISTS actor_email TEXT;

ALTER TABLE client_replies ADD COLUMN IF NOT EXISTS submitted_by TEXT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE proposed_updates ADD COLUMN IF NOT EXISTS reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL;
