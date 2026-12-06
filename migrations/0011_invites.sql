-- Who invited whom, for invite links and the Founding 50 campaign.
ALTER TABLE users ADD COLUMN invited_by INTEGER;
CREATE INDEX IF NOT EXISTS users_invited_by ON users(invited_by);
