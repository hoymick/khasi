-- Message requests: a chat from someone you don't follow and haven't written to waits in Requests
-- until you accept it. 'hidden' tucks a request away until that person writes again (since_id).
CREATE TABLE IF NOT EXISTS dm_state (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  other_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('accepted', 'hidden')),
  since_id INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, other_id)
);
