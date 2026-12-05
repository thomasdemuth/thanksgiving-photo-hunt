-- Autopilot: when the game ends, close calls count and the results show on every phone, with no host needed.
ALTER TABLE games ADD COLUMN autopilot INTEGER NOT NULL DEFAULT 0;
