CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

ALTER TABLE projects ADD COLUMN owner_id TEXT REFERENCES users(id);
ALTER TABLE tasks ADD COLUMN owner_id TEXT REFERENCES users(id);
CREATE INDEX idx_projects_owner ON projects(owner_id);
CREATE INDEX idx_tasks_owner ON tasks(owner_id);

CREATE TABLE auth_attempts (
  key TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts > 0)
);
CREATE INDEX idx_auth_attempts_window ON auth_attempts(window_start);

-- Enforce ownership and the empty-project rule even if requests race.
CREATE TRIGGER tasks_project_owner_insert
BEFORE INSERT ON tasks
WHEN NEW.owner_id IS NOT NULL AND NEW.projectId IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.projectId AND owner_id = NEW.owner_id)
BEGIN
  SELECT RAISE(ABORT, 'Project not found');
END;

CREATE TRIGGER tasks_project_owner_update
BEFORE UPDATE OF projectId, owner_id ON tasks
WHEN NEW.owner_id IS NOT NULL AND NEW.projectId IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.projectId AND owner_id = NEW.owner_id)
BEGIN
  SELECT RAISE(ABORT, 'Project not found');
END;

CREATE TRIGGER projects_restrict_delete
BEFORE DELETE ON projects
WHEN OLD.owner_id IS NOT NULL
 AND EXISTS (SELECT 1 FROM tasks WHERE projectId = OLD.id AND owner_id = OLD.owner_id)
BEGIN
  SELECT RAISE(ABORT, 'Project is not empty');
END;
