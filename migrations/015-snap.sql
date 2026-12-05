-- Game kinds. 'spot' = find where the photo was taken (GPS judges). 'snap' = photo prompts, everyone votes after.
ALTER TABLE games ADD COLUMN kind TEXT NOT NULL DEFAULT 'spot';
-- One vote per player per game, for another team's picture. Each vote is a point for that team.
CREATE TABLE IF NOT EXISTS votes (
  game_id TEXT NOT NULL, player_id TEXT NOT NULL, find_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (game_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_votes_find ON votes(find_id);
