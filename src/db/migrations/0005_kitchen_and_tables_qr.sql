-- Migración 0005: enrutamiento de cocinas separadas (oculta vs local) y pedidos QR por mesa

ALTER TABLE orders ADD COLUMN kitchen_station TEXT NOT NULL DEFAULT 'cocina_oculta';
ALTER TABLE orders ADD COLUMN table_id TEXT;
ALTER TABLE orders ADD COLUMN table_name TEXT;
ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT 'bot';

CREATE INDEX IF NOT EXISTS idx_orders_kitchen_status
  ON orders(kitchen_station, status, created_at);
