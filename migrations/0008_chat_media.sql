-- Photos and X Layer payments in direct messages.
ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'; -- text | image | payment
ALTER TABLE messages ADD COLUMN meta TEXT;                          -- payment: JSON {symbol, decimals, amount, tx, to}
ALTER TABLE messages ADD COLUMN pay_tx TEXT;                        -- a payment transaction can be shared once
CREATE UNIQUE INDEX IF NOT EXISTS messages_pay_tx ON messages(pay_tx);
CREATE TABLE IF NOT EXISTS message_images (
  message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data TEXT NOT NULL
);
