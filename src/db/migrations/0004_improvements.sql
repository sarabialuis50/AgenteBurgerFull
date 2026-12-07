-- Migración 0004: autoevaluación y automejora (Mejoras)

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
