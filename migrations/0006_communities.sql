-- Processor communities: a post can belong to one TapeOut processor's community (by processor number).
ALTER TABLE posts ADD COLUMN community INTEGER;
CREATE INDEX IF NOT EXISTS posts_community ON posts(community, id DESC);
-- Processors (by number) where the user's linked wallet held circuits at the last check, as ",0,393,".
ALTER TABLE users ADD COLUMN processors TEXT;
