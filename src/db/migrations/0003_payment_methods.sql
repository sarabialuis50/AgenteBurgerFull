-- Migración 0003: medios de pago (Colombia) con número/cuenta y código QR

CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  account_label TEXT NOT NULL DEFAULT 'Número / Cuenta',
  account_number TEXT DEFAULT '',
  holder_name TEXT DEFAULT '',
  instructions TEXT DEFAULT '',
  qr_data_url TEXT,
  enabled INTEGER NOT NULL DEFAULT 0,
  accent_color TEXT DEFAULT '#ea580c',
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_enabled
  ON payment_methods(enabled, sort);
