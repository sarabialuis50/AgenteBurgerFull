-- Migración 0002: gestión de mesas y asignación en reservas

CREATE TABLE IF NOT EXISTS restaurant_tables (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL DEFAULT 'Salón',
  capacity INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'disponible' CHECK (status IN ('disponible', 'ocupada', 'reservada', 'inactiva')),
  notes TEXT DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tables_status_cap
  ON restaurant_tables(status, capacity);

ALTER TABLE reservations ADD COLUMN table_id TEXT;
ALTER TABLE reservations ADD COLUMN table_name TEXT;
