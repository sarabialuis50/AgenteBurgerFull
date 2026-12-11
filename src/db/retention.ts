import { Db } from "./client";

/**
 * Política de retención de datos:
 * - Conversaciones (y sus mensajes/leads): 12 meses desde el último mensaje.
 * - Pedidos: se conservan indefinidamente por obligación contable/fiscal; a los 2 años
 *   solo se anonimizan los datos personales (nombre, teléfono, dirección y notas),
 *   manteniendo productos, importes, fechas y estado.
 */
export const CONVERSATION_RETENTION_MS = 365 * 24 * 3600_000;
export const ORDER_PII_RETENTION_MS = 2 * 365 * 24 * 3600_000;

export interface RetentionReport {
  conversations: number;
  messages: number;
  leads: number;
  ordersAnonymized: number;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function runRetention(db: Db, now = Date.now()): Promise<RetentionReport> {
  const conversationCutoff = now - CONVERSATION_RETENTION_MS;
  const oldConversations = await db.all<{ id: string }>(
    "SELECT id FROM conversations WHERE last_message_at < ?",
    [conversationCutoff],
  );
  const conversationIds = oldConversations.map((row) => row.id);

  let messages = 0;
  let leads = 0;
  const CHUNK = 50;

  for (const part of chunkArray(conversationIds, CHUNK)) {
    const placeholders = part.map(() => "?").join(", ");

    const deletedMessages = await db.run(
      `DELETE FROM messages WHERE conversation_id IN (${placeholders})`,
      part,
    );
    messages += deletedMessages.meta?.changes ?? 0;

    const deletedLeads = await db.run(
      `DELETE FROM leads WHERE conversation_id IN (${placeholders})`,
      part,
    );
    leads += deletedLeads.meta?.changes ?? 0;

    await db.batch([
      { sql: `DELETE FROM followup_sends WHERE conversation_id IN (${placeholders})`, params: part },
      { sql: `DELETE FROM survey_sends WHERE conversation_id IN (${placeholders})`, params: part },
      { sql: `DELETE FROM reengage_sends WHERE conversation_id IN (${placeholders})`, params: part },
      { sql: `DELETE FROM keyword_hits WHERE conversation_id IN (${placeholders})`, params: part },
      { sql: `DELETE FROM improvement_suggestions WHERE source_conversation_id IN (${placeholders})`, params: part },
      { sql: `UPDATE tickets SET summary = NULL WHERE conversation_id IN (${placeholders})`, params: part },
      // Evita referencias colgantes; los pedidos conservan sus datos financieros.
      { sql: `UPDATE customers SET conversation_id = NULL WHERE conversation_id IN (${placeholders})`, params: part },
      { sql: `UPDATE orders SET conversation_id = NULL WHERE conversation_id IN (${placeholders})`, params: part },
      { sql: `UPDATE reservations SET conversation_id = NULL WHERE conversation_id IN (${placeholders})`, params: part },
    ]);

    await db.run(
      `DELETE FROM conversations WHERE id IN (${placeholders})`,
      part,
    );
  }

  const orderCutoff = now - ORDER_PII_RETENTION_MS;
  const anonymized = await db.run(
    `UPDATE orders
     SET customer_name = 'Cliente eliminado',
         customer_phone = NULL,
         address = NULL,
         notes = NULL
     WHERE created_at < ?
       AND (
         customer_name IS NOT NULL OR customer_phone IS NOT NULL
         OR address IS NOT NULL OR notes IS NOT NULL
       )`,
    [orderCutoff],
  );

  return {
    conversations: conversationIds.length,
    messages,
    leads,
    ordersAnonymized: anonymized.meta?.changes ?? 0,
  };
}
