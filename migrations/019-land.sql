-- Land Grab (games.kind = 'land'): the play area is cut into squares. A claim is one team taking one square with a picture.
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, cell INTEGER NOT NULL, team_id TEXT NOT NULL, player_id TEXT, photo_id TEXT,
  proof_key TEXT, bonus INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_claims_game ON claims(game_id, created_at);
