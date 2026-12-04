-- Profile pictures, stored as small base64 images (resized to 320x320 in the browser before upload).
CREATE TABLE IF NOT EXISTS avatars (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
ALTER TABLE users ADD COLUMN avatar_at INTEGER;
