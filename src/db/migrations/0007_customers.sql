-- Base de clientes del restaurante (nombre, teléfono, dirección y estado)
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  phone_normalized TEXT,
  name_normalized TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'nuevo' CHECK (status IN ('nuevo', 'antiguo')),
  notes TEXT NOT NULL DEFAULT '',
  conversation_id TEXT,
  orders_count INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  last_order_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_phone_norm
  ON customers(phone_normalized);

CREATE INDEX IF NOT EXISTS idx_customers_name_norm
  ON customers(name_normalized);

CREATE INDEX IF NOT EXISTS idx_customers_status
  ON customers(status, created_at DESC);
