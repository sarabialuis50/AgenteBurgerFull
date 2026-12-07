import { Db } from "./client";

export type ImprovementKind = "leccion" | "conocimiento";
export type ImprovementStatus = "pending" | "applied" | "dismissed" | "reverted";

export interface ImprovementRow {
  id: string;
  kind: ImprovementKind;
  title: string;
  content: string;
  evidence: string;
  source_conversation_id: string | null;
  status: ImprovementStatus;
  applied_by: string | null;
  applied_kb_doc_id: string | null;
  needs_human_input: number; // 0 | 1
  created_at: number;
  applied_at: number | null;
}

export class ImprovementsRepo {
  constructor(private readonly db: Db) {}

  async listPending(limit = 40): Promise<ImprovementRow[]> {
    return this.db.all<ImprovementRow>(
      "SELECT * FROM improvement_suggestions WHERE status = 'pending' ORDER BY created_at DESC LIMIT ?",
      [limit],
    );
  }

  async listActiveLessons(limit = 15): Promise<ImprovementRow[]> {
    return this.db.all<ImprovementRow>(
      "SELECT * FROM improvement_suggestions WHERE kind = 'leccion' AND status = 'applied' ORDER BY applied_at DESC, created_at DESC LIMIT ?",
      [limit],
    );
  }

  async listHistory(limit = 30): Promise<ImprovementRow[]> {
    return this.db.all<ImprovementRow>(
      "SELECT * FROM improvement_suggestions WHERE status IN ('applied', 'dismissed', 'reverted') ORDER BY COALESCE(applied_at, created_at) DESC LIMIT ?",
      [limit],
    );
  }

  async getById(id: string): Promise<ImprovementRow | null> {
    return this.db.first<ImprovementRow>(
      "SELECT * FROM improvement_suggestions WHERE id = ?",
      [id],
    );
  }

  async existsForSource(kind: ImprovementKind, sourceConversationId: string): Promise<boolean> {
    const row = await this.db.first<{ id: string }>(
      "SELECT id FROM improvement_suggestions WHERE kind = ? AND source_conversation_id = ? LIMIT 1",
      [kind, sourceConversationId],
    );
    return Boolean(row);
  }

  async create(input: {
    kind: ImprovementKind;
    title: string;
    content: string;
    evidence?: string;
    sourceConversationId?: string | null;
    needsHumanInput?: boolean;
  }): Promise<ImprovementRow> {
    const id = crypto.randomUUID();
    const now = Date.now();
    const row: ImprovementRow = {
      id,
      kind: input.kind,
      title: input.title.trim(),
      content: input.content.trim(),
      evidence: (input.evidence ?? "").trim(),
      source_conversation_id: input.sourceConversationId ?? null,
      status: "pending",
      applied_by: null,
      applied_kb_doc_id: null,
      needs_human_input: input.needsHumanInput ? 1 : 0,
      created_at: now,
      applied_at: null,
    };

    await this.db.run(
      `INSERT INTO improvement_suggestions
       (id, kind, title, content, evidence, source_conversation_id, status, applied_by, applied_kb_doc_id, needs_human_input, created_at, applied_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?, ?, NULL)`,
      [
        row.id,
        row.kind,
        row.title,
        row.content,
        row.evidence,
        row.source_conversation_id,
        row.needs_human_input,
        row.created_at,
      ],
    );
    return row;
  }

  async markApplied(
    id: string,
    appliedBy: "admin" | "copilot",
    appliedKbDocId?: string | null,
  ): Promise<void> {
    await this.db.run(
      `UPDATE improvement_suggestions
       SET status = 'applied', applied_by = ?, applied_kb_doc_id = ?, applied_at = ?
       WHERE id = ?`,
      [appliedBy, appliedKbDocId ?? null, Date.now(), id],
    );
  }

  async markDismissed(id: string): Promise<void> {
    await this.db.run(
      "UPDATE improvement_suggestions SET status = 'dismissed', applied_at = ? WHERE id = ?",
      [Date.now(), id],
    );
  }

  async markReverted(id: string): Promise<void> {
    await this.db.run(
      "UPDATE improvement_suggestions SET status = 'reverted', applied_kb_doc_id = NULL, applied_at = ? WHERE id = ?",
      [Date.now(), id],
    );
  }
}
