-- When a user last changed their username (one change per 30 days).
ALTER TABLE users ADD COLUMN username_at INTEGER;
