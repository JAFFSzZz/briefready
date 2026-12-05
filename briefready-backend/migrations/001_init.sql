-- BriefReady PostgreSQL Schema — Migration 001 (Non-destructive, forward-only)
-- Review before applying in production. Never drops or truncates tables.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Product & Freelance Studio',
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  original_request TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'ai',
  fallback_reason TEXT,
  analysis_duration TEXT,
  generated_brief JSONB,
  brief_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  scope_check JSONB,
  status TEXT NOT NULL DEFAULT 'Needs clarification',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_owner_updated ON projects(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS project_messages (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  message_type TEXT NOT NULL,
  text TEXT NOT NULL,
  unmatched JSONB NOT NULL DEFAULT '[]'::jsonb,
  source TEXT,
  fallback_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, id)
);

CREATE TABLE IF NOT EXISTS requirements (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  req_key TEXT NOT NULL,
  name TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  scope TEXT NOT NULL,
  lifecycle_status TEXT,
  category TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  confidence DOUBLE PRECISION,
  notes TEXT,
  explanation TEXT,
  question TEXT,
  source_excerpt TEXT,
  source_start INTEGER,
  source_end INTEGER,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, id)
);

CREATE INDEX IF NOT EXISTS idx_requirements_project ON requirements(project_id, sort_order);

CREATE TABLE IF NOT EXISTS client_replies (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  reply_text TEXT NOT NULL,
  analysis_result JSONB NOT NULL DEFAULT '{}'::jsonb,
  source TEXT NOT NULL DEFAULT 'ai',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_replies_project ON client_replies(project_id, created_at);

CREATE TABLE IF NOT EXISTS proposed_updates (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  reply_id TEXT REFERENCES client_replies(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  req_id TEXT,
  proposal_type TEXT NOT NULL,
  req_key TEXT,
  req_name TEXT NOT NULL,
  category TEXT NOT NULL,
  previous_value TEXT,
  previous_status TEXT,
  previous_quote TEXT,
  proposed_value TEXT,
  proposed_status TEXT NOT NULL,
  proposed_scope TEXT NOT NULL,
  quote TEXT NOT NULL,
  source_start INTEGER,
  source_end INTEGER,
  explanation TEXT,
  action TEXT,
  question TEXT,
  decision TEXT NOT NULL DEFAULT 'pending',
  source TEXT NOT NULL DEFAULT 'ai',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  PRIMARY KEY (project_id, id)
);

CREATE INDEX IF NOT EXISTS idx_proposed_updates_project ON proposed_updates(project_id, created_at);

CREATE TABLE IF NOT EXISTS change_history (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  req_id TEXT NOT NULL,
  event TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  source_message_id TEXT,
  quote TEXT,
  actor TEXT NOT NULL,
  proposed_by TEXT,
  superseded BOOLEAN NOT NULL DEFAULT FALSE,
  status_from TEXT,
  status_to TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_change_history_project ON change_history(project_id, created_at);
