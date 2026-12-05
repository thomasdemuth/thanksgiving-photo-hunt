-- Passes: one host pays, everyone else joins free. Free games hold 8 players; a pass raises that to 50.
ALTER TABLE hosts ADD COLUMN pass_kind TEXT;
ALTER TABLE hosts ADD COLUMN pass_until INTEGER;
-- One row per paid checkout, so a repeated webhook can't grant a pass twice.
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, host_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER, email TEXT, created_at INTEGER NOT NULL
);
