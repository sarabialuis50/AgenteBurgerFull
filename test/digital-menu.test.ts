import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { loadRestaurantConfig } from "../src/config";
import { buildRestaurantSystemPrompt } from "../src/system-prompt";
import { Db } from "../src/db/client";
import { SettingsRepo, SETTING_KEYS } from "../src/db/settings";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Menú digital externo", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("carga el enlace y lo incluye en el prompt con las dos opciones", async () => {
    const repo = new SettingsRepo(new Db(ctx.db));
    await repo.set(SETTING_KEYS.DIGITAL_MENU_URL, "https://app.example.com/menu");
    await repo.set(SETTING_KEYS.DIGITAL_MENU_LABEL, "Carta online");
    await repo.set(SETTING_KEYS.DIGITAL_MENU_OFFER, "1");

    const cfg = await loadRestaurantConfig(ctx.env as any);
    expect(cfg.digitalMenuUrl).toBe("https://app.example.com/menu");
    expect(cfg.digitalMenuLabel).toBe("Carta online");
    expect(cfg.offerDigitalMenu).toBe(true);

    const prompt = buildRestaurantSystemPrompt(cfg, "whatsapp");
    expect(prompt).toContain("https://app.example.com/menu");
    expect(prompt).toContain("DOS opciones");
    expect(prompt).toContain("iniciar una conversación nueva");
    expect(prompt).toContain("consultarMenu");
    expect(prompt).toContain("No inventes enlaces");
  });

  it("si se desactiva la oferta inicial, no la menciona", async () => {
    const repo = new SettingsRepo(new Db(ctx.db));
    await repo.set(SETTING_KEYS.DIGITAL_MENU_URL, "https://app.example.com/menu");
    await repo.set(SETTING_KEYS.DIGITAL_MENU_OFFER, "0");

    const cfg = await loadRestaurantConfig(ctx.env as any);
    const prompt = buildRestaurantSystemPrompt(cfg, "whatsapp");
    expect(prompt).toContain("https://app.example.com/menu");
    expect(prompt).not.toContain("iniciar una conversación nueva");
  });

  it("sin enlace no agrega reglas de menú externo", async () => {
    const cfg = await loadRestaurantConfig(ctx.env as any);
    const prompt = buildRestaurantSystemPrompt(cfg, "whatsapp");
    expect(prompt).not.toContain("Menú digital externo");
  });

  it("guarda la URL desde Configuración y descarta esquemas inválidos", async () => {
    const headers = { ...authHeaders(ctx.env.DASHBOARD_PASSWORD), "Content-Type": "application/x-www-form-urlencoded" };

    const valid = await app.fetch(
      new Request("http://localhost/admin/settings", {
        method: "POST",
        headers,
        body: new URLSearchParams({
          restaurant_name: "Burger Full",
          digital_menu_url: "https://app.example.com/menu",
          digital_menu_label: "Carta online",
          digital_menu_offer: "1",
        }).toString(),
      }),
      ctx.env as any,
    );
    expect(valid.status).toBe(303);

    let cfg = await loadRestaurantConfig(ctx.env as any);
    expect(cfg.digitalMenuUrl).toBe("https://app.example.com/menu");
    expect(cfg.digitalMenuLabel).toBe("Carta online");
    expect(cfg.offerDigitalMenu).toBe(true);

    const invalid = await app.fetch(
      new Request("http://localhost/admin/settings", {
        method: "POST",
        headers,
        body: new URLSearchParams({
          restaurant_name: "Burger Full",
          digital_menu_url: "javascript:alert(1)",
        }).toString(),
      }),
      ctx.env as any,
    );
    expect(invalid.status).toBe(303);

    cfg = await loadRestaurantConfig(ctx.env as any);
    expect(cfg.digitalMenuUrl).toBe("");
  });

  it("la vista de Configuración muestra los campos del menú digital", async () => {
    const res = await app.fetch(
      new Request("http://localhost/admin/settings", {
        headers: authHeaders(ctx.env.DASHBOARD_PASSWORD),
      }),
      ctx.env as any,
    );
    const html = await res.text();
    expect(html).toContain('name="digital_menu_url"');
    expect(html).toContain('name="digital_menu_label"');
    expect(html).toContain('name="digital_menu_offer"');
  });
});
