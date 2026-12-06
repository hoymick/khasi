-- Free first circuits from Khasi's gift wallet, decided by the Khasi Gift Chip.
CREATE TABLE IF NOT EXISTS gift_stock (
  circuit_id INTEGER PRIMARY KEY,
  given_to INTEGER,
  wallet TEXT,
  tx TEXT,
  gas_tx TEXT,
  given_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS gift_stock_user ON gift_stock(given_to) WHERE given_to IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS gift_stock_wallet ON gift_stock(wallet) WHERE wallet IS NOT NULL;
CREATE TABLE IF NOT EXISTS gift_state (id INTEGER PRIMARY KEY CHECK (id = 1), nonce INTEGER NOT NULL DEFAULT 0);
