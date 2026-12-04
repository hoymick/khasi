-- Official Khasi communities (slugs defined in src/spaces.js) and who joined them.
ALTER TABLE posts ADD COLUMN space TEXT;
CREATE INDEX IF NOT EXISTS posts_space ON posts(space, id DESC);
CREATE TABLE IF NOT EXISTS space_members (
  slug TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (slug, user_id)
);
CREATE INDEX IF NOT EXISTS space_members_user ON space_members(user_id);
