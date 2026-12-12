-- Esquema D1 para Agente Burger Full (Bot de Restaurante)

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  channel_user_id TEXT NOT NULL,
  display_name TEXT,
  started_at INTEGER NOT NULL,
  last_message_at INTEGER NOT NULL,
  paused_until INTEGER,
  open_ticket_id TEXT,
  no_followup INTEGER NOT NULL DEFAULT 0,
  metadata TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_conv_channel_user
  ON conversations(channel, channel_user_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'owner', 'tool')),
  content TEXT NOT NULL,
  tool_calls TEXT,
  model_used TEXT,
  input_tokens INTEGER DEFAULT 0,
  output_tokens INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_created
  ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  name TEXT,
  phone TEXT,
  email TEXT,
  interest TEXT,
  status TEXT NOT NULL DEFAULT 'nuevo',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'abierto',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS keyword_hits (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  keyword TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  price INTEGER NOT NULL,
  available INTEGER NOT NULL DEFAULT 1,
  notes TEXT DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menu_cat_avail
  ON menu_items(category, available);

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

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  table_id TEXT,
  table_name TEXT,
  name TEXT NOT NULL,
  phone TEXT,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  party_size INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status IN ('pendiente', 'confirmada', 'cancelada', 'completada')),
  notes TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reservations_date_time
  ON reservations(date, time);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reservations_active_slot
  ON reservations(date, time, table_id)
  WHERE table_id IS NOT NULL AND status IN ('pendiente', 'confirmada');

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  items_json TEXT NOT NULL,
  total INTEGER NOT NULL,
  delivery_type TEXT NOT NULL,
  kitchen_station TEXT NOT NULL DEFAULT 'cocina_oculta',
  table_id TEXT,
  table_name TEXT,
  source TEXT NOT NULL DEFAULT 'bot',
  address TEXT,
  notes TEXT,
  payment_method TEXT,
  status TEXT NOT NULL DEFAULT 'nuevo'
    CHECK (status IN ('nuevo', 'preparando', 'listo', 'entregado', 'cancelado')),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status
  ON orders(status, created_at);

CREATE INDEX IF NOT EXISTS idx_orders_kitchen_status
  ON orders(kitchen_station, status, created_at);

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

CREATE TABLE IF NOT EXISTS followup_sends (
  conversation_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, reason)
);

CREATE TABLE IF NOT EXISTS survey_sends (
  conversation_id TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reengage_sends (
  conversation_id TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS message_dedup (
  message_id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dedup_expires
  ON message_dedup(expires_at);

CREATE TABLE IF NOT EXISTS kb_documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS web_rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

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

CREATE TABLE IF NOT EXISTS improvement_suggestions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('leccion', 'conocimiento')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  evidence TEXT NOT NULL DEFAULT '',
  source_conversation_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'dismissed', 'reverted')),
  applied_by TEXT,
  applied_kb_doc_id TEXT,
  needs_human_input INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  applied_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_improvements_status
  ON improvement_suggestions(status, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role_label TEXT NOT NULL DEFAULT 'Operador',
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
