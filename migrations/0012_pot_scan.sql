-- Running tally of Community Pot claims read from X Layer's event log (the node serves 100 blocks per query).
CREATE TABLE IF NOT EXISTS pot_scan (id INTEGER PRIMARY KEY CHECK (id = 1), block INTEGER NOT NULL, claims INTEGER NOT NULL DEFAULT 0, paid TEXT NOT NULL DEFAULT '0', wallets TEXT NOT NULL DEFAULT '', checked_at INTEGER NOT NULL DEFAULT 0);
