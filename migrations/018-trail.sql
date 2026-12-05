-- Breadcrumbs (games.kind = 'trail'): one photo at a time. A hint a team took for a photo; each costs two minutes.
CREATE TABLE IF NOT EXISTS hints (
  game_id TEXT NOT NULL, team_id TEXT NOT NULL, photo_id TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, team_id, photo_id)
);
