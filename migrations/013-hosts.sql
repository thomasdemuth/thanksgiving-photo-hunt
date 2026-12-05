-- Many games at once. A host is an account (a browser at first, an email once they add one) and can
-- run any number of games; each game has its own 4-letter join code.
CREATE TABLE IF NOT EXISTS hosts (
  id TEXT PRIMARY KEY, email TEXT, created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_hosts_email ON hosts(email) WHERE email IS NOT NULL;
CREATE TABLE IF NOT EXISTS host_sessions (
  token_hash TEXT PRIMARY KEY, host_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
-- One-time sign-in links sent by email. host_id is the browser account that asked, if any.
CREATE TABLE IF NOT EXISTS host_login_tokens (
  token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, host_id TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
);
-- Who may run a game. 'owner' as host_id is the main password (ADMIN_PASSWORD), where one is set.
CREATE TABLE IF NOT EXISTS game_hosts (
  game_id TEXT NOT NULL, host_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (game_id, host_id)
);
CREATE INDEX IF NOT EXISTS idx_game_hosts_host ON game_hosts(host_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_games_code ON games(join_code) WHERE join_code IS NOT NULL;
ALTER TABLE photo_sets ADD COLUMN host_id TEXT NOT NULL DEFAULT 'owner';
