-- Trust Chip: reports, and which messages the chip sent to Requests.
CREATE TABLE IF NOT EXISTS reports (
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (reporter_id, user_id)
);
CREATE INDEX IF NOT EXISTS reports_user ON reports(user_id, created_at);
ALTER TABLE messages ADD COLUMN req INTEGER NOT NULL DEFAULT 0;
-- Existing chats keep tonight's rule: a stranger's message you never answered or accepted is a request.
UPDATE messages SET req = 1 WHERE
  NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = messages.recipient_id AND f.followee_id = messages.sender_id)
  AND NOT EXISTS (SELECT 1 FROM messages s WHERE s.sender_id = messages.recipient_id AND s.recipient_id = messages.sender_id)
  AND NOT EXISTS (SELECT 1 FROM dm_state a WHERE a.user_id = messages.recipient_id AND a.other_id = messages.sender_id AND a.state = 'accepted');
