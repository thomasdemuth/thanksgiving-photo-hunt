CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'setup',
  boundary_geojson TEXT, join_code TEXT, started_at INTEGER, ends_at INTEGER,
  revealed_at INTEGER, version INTEGER NOT NULL DEFAULT 0, tutorial_at INTEGER,
  home_lat REAL, home_lng REAL, home_label TEXT, announce_text TEXT, announce_at INTEGER,
  random_teams INTEGER NOT NULL DEFAULT 0, teams_at INTEGER, teams_ready INTEGER NOT NULL DEFAULT 0, tv_settings TEXT, tv_cmd TEXT, tv_cmd_at INTEGER, set_id TEXT, autopilot INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'spot', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, team_id TEXT NOT NULL, name TEXT NOT NULL,
  name_key TEXT NOT NULL, token TEXT NOT NULL UNIQUE, last_lat REAL, last_lng REAL,
  last_accuracy REAL, last_seen_at INTEGER, kicked_at INTEGER, loc_state TEXT, loc_at INTEGER, adult INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, title TEXT, difficulty INTEGER NOT NULL DEFAULT 1,
  points INTEGER NOT NULL DEFAULT 1, lat REAL, lng REAL, radius_m INTEGER NOT NULL DEFAULT 40,
  hint TEXT, image_key TEXT NOT NULL, thumb_key TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS finds (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, photo_id TEXT NOT NULL, team_id TEXT NOT NULL,
  player_id TEXT, lat REAL, lng REAL, accuracy_m REAL, distance_m REAL, proof_key TEXT,
  status TEXT NOT NULL, created_at INTEGER NOT NULL, judged_at INTEGER
);
CREATE TABLE IF NOT EXISTS pings (
  player_id TEXT NOT NULL, game_id TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_teams_game ON teams(game_id);
CREATE INDEX IF NOT EXISTS idx_players_game ON players(game_id, name_key);
CREATE INDEX IF NOT EXISTS idx_photos_game ON photos(game_id);
CREATE INDEX IF NOT EXISTS idx_finds_game ON finds(game_id);
CREATE INDEX IF NOT EXISTS idx_finds_team_photo ON finds(team_id, photo_id);
CREATE INDEX IF NOT EXISTS idx_pings_player ON pings(player_id, at);
CREATE INDEX IF NOT EXISTS idx_pings_game ON pings(game_id, at);
CREATE INDEX IF NOT EXISTS idx_games_created ON games(created_at);
CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_invites (
  token_hash TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY, admin_id TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admins_name ON admins(name_key);
CREATE TABLE IF NOT EXISTS photo_sets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  boundary_geojson TEXT, home_lat REAL, home_lng REAL, home_label TEXT, host_id TEXT NOT NULL DEFAULT 'owner'
);
CREATE TABLE IF NOT EXISTS photo_set_items (
  id TEXT PRIMARY KEY, set_id TEXT NOT NULL, title TEXT, difficulty INTEGER NOT NULL DEFAULT 1,
  points INTEGER NOT NULL DEFAULT 1, lat REAL, lng REAL, radius_m INTEGER NOT NULL DEFAULT 40,
  hint TEXT, image_key TEXT NOT NULL, thumb_key TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_set_items_set ON photo_set_items(set_id);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, team_id TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_game ON messages(game_id, created_at);
CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);
CREATE TABLE IF NOT EXISTS hosts (
  id TEXT PRIMARY KEY, email TEXT, pass_kind TEXT, pass_until INTEGER, created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_hosts_email ON hosts(email) WHERE email IS NOT NULL;
CREATE TABLE IF NOT EXISTS host_sessions (
  token_hash TEXT PRIMARY KEY, host_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS host_login_tokens (
  token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, host_id TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
);
CREATE TABLE IF NOT EXISTS game_hosts (
  game_id TEXT NOT NULL, host_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (game_id, host_id)
);
CREATE INDEX IF NOT EXISTS idx_game_hosts_host ON game_hosts(host_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_games_code ON games(join_code) WHERE join_code IS NOT NULL;
CREATE TABLE IF NOT EXISTS votes (
  game_id TEXT NOT NULL, player_id TEXT NOT NULL, find_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (game_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_votes_find ON votes(find_id);
CREATE TABLE IF NOT EXISTS stars (
  game_id TEXT NOT NULL, team_id TEXT NOT NULL, photo_id TEXT NOT NULL, player_id TEXT, created_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, team_id, photo_id)
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, host_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER, email TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS hints (
  game_id TEXT NOT NULL, team_id TEXT NOT NULL, photo_id TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, team_id, photo_id)
);
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, cell INTEGER NOT NULL, team_id TEXT NOT NULL, player_id TEXT, photo_id TEXT,
  proof_key TEXT, bonus INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_claims_game ON claims(game_id, created_at);
