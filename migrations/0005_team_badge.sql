-- Staff marker, set by hand by the operator (wrangler d1 execute). Shown as a "Khasi dev" badge.
-- It is separate from the TapeOut circuit badge, which only comes from a linked wallet that holds a circuit.
ALTER TABLE users ADD COLUMN role TEXT;
