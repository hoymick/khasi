-- "Is typing…" in chats: when someone last typed to someone else (kept only a few seconds' worth of meaning).
CREATE TABLE IF NOT EXISTS typing (user_id INTEGER NOT NULL, other_id INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, other_id));
