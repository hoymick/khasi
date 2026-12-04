-- When the user last opened their notifications (likes, replies and follows are derived from existing tables).
ALTER TABLE users ADD COLUMN notif_seen_at INTEGER NOT NULL DEFAULT 0;
