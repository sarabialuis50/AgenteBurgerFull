-- Migración inicial 0001: esquema completo de restaurante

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

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  name TEXT NOT NULL,
  phone TEXT,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  party_size INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente',
  notes TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reservations_date_time
  ON reservations(date, time);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  items_json TEXT NOT NULL,
  total INTEGER NOT NULL,
  delivery_type TEXT NOT NULL,
  address TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'nuevo',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status
  ON orders(status, created_at);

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
