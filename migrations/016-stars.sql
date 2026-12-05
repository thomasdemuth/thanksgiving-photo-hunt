-- A team's shortlist: any teammate can star a photo ("we think we know this one") and the whole team sees it.
CREATE TABLE IF NOT EXISTS stars (
  game_id TEXT NOT NULL, team_id TEXT NOT NULL, photo_id TEXT NOT NULL, player_id TEXT, created_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, team_id, photo_id)
);
