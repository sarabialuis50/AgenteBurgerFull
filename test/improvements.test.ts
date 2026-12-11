import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { MessagesRepo } from "../src/db/messages";
import { TicketsRepo } from "../src/db/tickets";
import { KbRepo } from "../src/db/kb";
import { ImprovementsRepo } from "../src/db/improvements";
import { SETTING_KEYS, SettingsRepo } from "../src/db/settings";
import { loadRestaurantConfig } from "../src/config";
import { buildRestaurantSystemPrompt } from "../src/system-prompt";
import {
  applyImprovement,
  detectImprovements,
  revertImprovement,
  runCopilotAutoApply,
} from "../src/improvements/engine";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Sección Mejoras (Autoevaluación y Automejora reversible)", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("detecta lección por intervención del dueño y hueco de conocimiento por bloqueo del bot", async () => {
    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const msgs = new MessagesRepo(db);
    const tickets = new TicketsRepo(db);

    // 1. Conversación con intervención humana (owner)
    const conv1 = await convs.getOrCreate("whatsapp", "573001112233", "Camila");
    await msgs.append({
      conversationId: conv1.id,
      role: "user",
      content: "¿Tienen menú infantil para niños?",
    });
    await msgs.append({
      conversationId: conv1.id,
      role: "owner",
      content: "Sí claro, tenemos mini burger con papas y jugo por $18.000.",
    });

    // 2. Conversación bloqueada (ticket + respuesta de incertidumbre)
    const conv2 = await convs.getOrCreate("instagram", "ig_999", "Mateo");
    await msgs.append({
      conversationId: conv2.id,
      role: "user",
      content: "¿Aceptan reservas para eventos privados de 40 personas?",
    });
    await msgs.append({
      conversationId: conv2.id,
      role: "assistant",
      content: "No tengo esa información exacta, en breve se comunicarán contigo.",
    });
    await tickets.create({
      conversationId: conv2.id,
      reason: "Evento privado 40 personas",
    });

    // Quitamos OPENAI_API_KEY de prueba para validar la detección heurística determinística sin red
    const envNoLlm = { ...ctx.env, OPENAI_API_KEY: undefined };
    const detected = await detectImprovements(envNoLlm as any, 14);
    expect(detected.lessons).toBe(1);
    expect(detected.knowledge).toBe(1);

    const repo = new ImprovementsRepo(db);
    const pending = await repo.listPending();
    expect(pending).toHaveLength(2);

    const lesson = pending.find((p) => p.kind === "leccion")!;
    const kbSug = pending.find((p) => p.kind === "conocimiento")!;
    expect(lesson.evidence).toContain("Camila");
    expect(kbSug.needs_human_input).toBe(1);

    // Aplicar lección -> aparece en prompt y es reversible
    const resLesson = await applyImprovement(envNoLlm as any, lesson.id, "admin");
    expect(resLesson.ok).toBe(true);

    const active = await repo.listActiveLessons();
    expect(active).toHaveLength(1);

    const cfg = await loadRestaurantConfig(envNoLlm as any);
    const prompt = buildRestaurantSystemPrompt(cfg, "whatsapp", active.map((a) => a.content));
    expect(prompt).toContain("LECCIONES APRENDIDAS DEL RESTAURANTE");
    expect(prompt).toContain(lesson.content);

    // Revertir lección -> sale del prompt
    await revertImprovement(envNoLlm as any, lesson.id);
    expect(await repo.listActiveLessons()).toHaveLength(0);

    // Aplicar conocimiento -> crea documento en kb_documents; revertir -> lo elimina
    const resKb = await applyImprovement(envNoLlm as any, kbSug.id, "admin");
    expect(resKb.ok).toBe(true);
    const kbDocs = await new KbRepo(db).listAll();
    expect(kbDocs).toHaveLength(1);

    await revertImprovement(envNoLlm as any, kbSug.id);
    expect(await new KbRepo(db).listAll()).toHaveLength(0);
  });

  it("modo copiloto auto-aplica solo conocimientos seguros y nunca lecciones", async () => {
    const db = new Db(ctx.db);
    const repo = new ImprovementsRepo(db);

    await repo.create({
      kind: "leccion",
      title: "Saludar con amabilidad y ofrecer menú del día",
      content: "Saluda amablemente y menciona el menú del día si preguntan recomendaciones.",
      needsHumanInput: false,
    });
    await repo.create({
      kind: "conocimiento",
      title: "Horario festivos [COMPLETAR]",
      content: "Falta definir el horario de festivos.",
      needsHumanInput: true,
    });
    await repo.create({
      kind: "conocimiento",
      title: "Empaque para llevar",
      content: "Los pedidos para llevar se entregan en bolsa sellada.",
      needsHumanInput: false,
    });

    await new SettingsRepo(db).set(SETTING_KEYS.IMPROVEMENTS_MODE, "copilot");
    const auto = await runCopilotAutoApply(ctx.env as any);
    expect(auto.applied).toBe(1);

    const pending = await repo.listPending();
    expect(pending).toHaveLength(2);
    expect(pending.some((p) => p.kind === "leccion")).toBe(true);
    expect(pending.some((p) => p.needs_human_input === 1)).toBe(true);

    // Ninguna lección se aplica automáticamente.
    expect(await repo.listActiveLessons()).toHaveLength(0);

    const docs = await new KbRepo(db).listAll();
    expect(docs.map((d) => d.title)).toContain("Empaque para llevar");
  });

  it("soporta rutas /admin/improvements, /admin/mejoras y acciones apply/dismiss/mode", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const redir = await app.fetch(
      new Request("http://localhost/admin/mejoras", { headers }),
      ctx.env as any,
    );
    expect(redir.status).toBe(302);
    expect(redir.headers.get("Location")).toBe("/admin/improvements");

    const repo = new ImprovementsRepo(new Db(ctx.db));
    const sug = await repo.create({
      kind: "leccion",
      title: "Confirmar salsas aparte en domicilios",
      content: "Pregunta siempre si desea salsas aparte antes de cerrar un pedido a domicilio.",
    });

    const applyRes = await app.fetch(
      new Request(`http://localhost/admin/improvements/${sug.id}/apply`, {
        method: "POST",
        headers,
      }),
      ctx.env as any,
    );
    expect(applyRes.status).toBe(303);
    expect(applyRes.headers.get("Location")).toBe("/admin/improvements?applied=1");

    const pageRes = await app.fetch(
      new Request("http://localhost/admin/improvements?applied=1", { headers }),
      ctx.env as any,
    );
    expect(pageRes.status).toBe(200);
    const html = await pageRes.text();
    expect(html).toContain("Mejora aplicada");
    expect(html).toContain("Confirmar salsas aparte en domicilios");
    expect(html).toContain("(1/15)");
  });
});
