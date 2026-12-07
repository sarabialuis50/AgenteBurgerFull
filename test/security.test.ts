import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { hmacSha256Hex } from "../src/channels/crypto";
import { createTestEnv } from "./helpers/miniflare";

describe("Seguridad, firmas y rutas públicas", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("GET /health responde 200 ok", async () => {
    const res = await app.fetch(new Request("http://localhost/health"), ctx.env as any);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  it("GET /privacidad abre sin login y muestra datos del restaurante", async () => {
    const res = await app.fetch(new Request("http://localhost/privacidad"), ctx.env as any);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Política de privacidad");
    expect(html).toContain("Burger Full");
  });

  it("GET /admin sin credenciales responde 401", async () => {
    const res = await app.fetch(new Request("http://localhost/admin/overview"), ctx.env as any);
    expect(res.status).toBe(401);
  });

  it("POST /webhooks/whatsapp rechaza firma inválida o ausente con 403", async () => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const resNoSig = await app.fetch(
      new Request("http://localhost/webhooks/whatsapp", {
        method: "POST",
        body,
      }),
      ctx.env as any,
    );
    expect(resNoSig.status).toBe(403);

    const resBadSig = await app.fetch(
      new Request("http://localhost/webhooks/whatsapp", {
        method: "POST",
        headers: { "X-Hub-Signature-256": "sha256=deadbeef" },
        body,
      }),
      ctx.env as any,
    );
    expect(resBadSig.status).toBe(403);
  });

  it("POST /webhooks/whatsapp acepta firma HMAC-SHA256 válida", async () => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const sig = await hmacSha256Hex(ctx.env.APP_SECRET, body);
    const res = await app.fetch(
      new Request("http://localhost/webhooks/whatsapp", {
        method: "POST",
        headers: { "X-Hub-Signature-256": `sha256=${sig}` },
        body,
      }),
      ctx.env as any,
    );
    expect(res.status).toBe(200);
  });

  it("POST /webhooks/meta rechaza firma inválida con 403", async () => {
    const res = await app.fetch(
      new Request("http://localhost/webhooks/meta", {
        method: "POST",
        headers: { "X-Hub-Signature-256": "sha256=0000" },
        body: JSON.stringify({ object: "page", entry: [] }),
      }),
      ctx.env as any,
    );
    expect(res.status).toBe(403);
  });

  it("POST /webhooks/telegram rechaza secret_token inválido con 403", async () => {
    const res = await app.fetch(
      new Request("http://localhost/webhooks/telegram", {
        method: "POST",
        headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong" },
        body: JSON.stringify({ update_id: 1 }),
      }),
      ctx.env as any,
    );
    expect(res.status).toBe(403);
  });

  it("GET /webhooks/whatsapp y /webhooks/meta validan verify_token", async () => {
    const waOk = await app.fetch(
      new Request("http://localhost/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wa_verify_123&hub.challenge=CHAL"),
      ctx.env as any,
    );
    expect(waOk.status).toBe(200);
    expect(await waOk.text()).toBe("CHAL");

    const waFail = await app.fetch(
      new Request("http://localhost/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=CHAL"),
      ctx.env as any,
    );
    expect(waFail.status).toBe(403);

    const metaOk = await app.fetch(
      new Request("http://localhost/webhooks/meta?hub.mode=subscribe&hub.verify_token=meta_verify_123&hub.challenge=MCHAL"),
      ctx.env as any,
    );
    expect(metaOk.status).toBe(200);
    expect(await metaOk.text()).toBe("MCHAL");
  });
});
