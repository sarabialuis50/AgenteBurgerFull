import type { Env } from "../../env";
import type { RestaurantConfig } from "../../config";
import { escapeHtml } from "../../public/privacy";

export interface ChannelConnectionCard {
  id: "web" | "telegram" | "whatsapp" | "instagram" | "messenger";
  name: string;
  badge: string;
  description: string;
  accentHex: string;
  icon: string;
  connected: boolean;
  missingSecrets: string[];
  setupHint: string;
  snippetLabel: string;
  snippetValue: string;
  extraNote?: string;
}

export interface ServiceStatusItem {
  name: string;
  connected: boolean;
  detail: string;
  missing: string[];
}

export interface ConnectionsSummary {
  channels: ChannelConnectionCard[];
  services: ServiceStatusItem[];
  connectedCount: number;
  totalChannels: number;
}

function hasValue(v: string | undefined | null): boolean {
  return Boolean(v && v.trim().length > 0);
}

export function computeConnectionsStatus(
  env: Env,
  cfg: RestaurantConfig,
  baseUrl: string,
): ConnectionsSummary {
  const cleanBase = baseUrl.replace(/\/$/, "");

  // 1. Sitio web (widget embebible)
  const webOrigins = env.WEB_ALLOWED_ORIGINS?.trim() || "*";
  const webCard: ChannelConnectionCard = {
    id: "web",
    name: "Sitio web",
    badge: "WEB",
    description: "Burbuja de chat embebible para atender visitantes en tu página o menú digital.",
    accentHex: "#ea580c",
    icon: "globe",
    connected: true,
    missingSecrets: [],
    setupHint: `Orígenes permitidos: ${webOrigins}. Pega este script antes de </body> en tu sitio:`,
    snippetLabel: "Código de inserción",
    snippetValue: `<script src="${cleanBase}/widget.js" defer></script>`,
    extraNote: "Configura WEB_ALLOWED_ORIGINS para restringir a tu dominio en producción.",
  };

  // 2. Telegram
  const tgMissing: string[] = [];
  if (!hasValue(env.TELEGRAM_BOT_TOKEN)) tgMissing.push("TELEGRAM_BOT_TOKEN");
  if (!hasValue(env.TELEGRAM_WEBHOOK_SECRET)) tgMissing.push("TELEGRAM_WEBHOOK_SECRET");
  const tgCard: ChannelConnectionCard = {
    id: "telegram",
    name: "Telegram",
    badge: "OFICIAL",
    description: "Bot directo de Telegram — gratis y el más rápido de conectar para pruebas o clientes.",
    accentHex: "#229ED9",
    icon: "send",
    connected: tgMissing.length === 0,
    missingSecrets: tgMissing,
    setupHint: "Crea el bot en @BotFather y registra este webhook con tu TELEGRAM_WEBHOOK_SECRET.",
    snippetLabel: "Webhook",
    snippetValue: `${cleanBase}/webhooks/telegram`,
  };

  // 3. WhatsApp Cloud API (Meta oficial, sin Twilio)
  const waMissing: string[] = [];
  if (!hasValue(env.APP_SECRET)) waMissing.push("APP_SECRET");
  if (!hasValue(env.WHATSAPP_VERIFY_TOKEN)) waMissing.push("WHATSAPP_VERIFY_TOKEN");
  if (!hasValue(env.WHATSAPP_ACCESS_TOKEN)) waMissing.push("WHATSAPP_ACCESS_TOKEN");
  if (!hasValue(env.WHATSAPP_PHONE_NUMBER_ID)) waMissing.push("WHATSAPP_PHONE_NUMBER_ID");
  const waCard: ChannelConnectionCard = {
    id: "whatsapp",
    name: "WhatsApp (Oficial · Cloud API)",
    badge: "META",
    description: "WhatsApp directo con Meta Cloud API, sin intermediarios ni costos de BSP.",
    accentHex: "#25D366",
    icon: "message-circle",
    connected: waMissing.length === 0,
    missingSecrets: waMissing,
    setupHint: "En Meta Developers → WhatsApp → Configuración: pega la URL, tu Verify Token y suscribe el campo messages.",
    snippetLabel: "Webhook",
    snippetValue: `${cleanBase}/webhooks/whatsapp`,
  };

  // 4. Instagram (Meta)
  const igMissing: string[] = [];
  if (!hasValue(env.APP_SECRET)) igMissing.push("APP_SECRET");
  if (!hasValue(env.META_VERIFY_TOKEN)) igMissing.push("META_VERIFY_TOKEN");
  if (!hasValue(env.INSTAGRAM_ACCESS_TOKEN) && !hasValue(env.PAGE_ACCESS_TOKEN)) {
    igMissing.push("INSTAGRAM_ACCESS_TOKEN (o PAGE_ACCESS_TOKEN)");
  }
  const igCard: ChannelConnectionCard = {
    id: "instagram",
    name: "Instagram (Meta)",
    badge: "META",
    description: "Responde DMs de Instagram automáticamente usando la API oficial de Meta.",
    accentHex: "#E1306C",
    icon: "instagram",
    connected: igMissing.length === 0,
    missingSecrets: igMissing,
    setupHint: "En Meta Developers → Instagram → Webhooks: suscribe messages hacia esta URL con META_VERIFY_TOKEN.",
    snippetLabel: "Webhook",
    snippetValue: `${cleanBase}/webhooks/meta`,
  };

  // 5. Facebook Messenger (Meta)
  const fbMissing: string[] = [];
  if (!hasValue(env.APP_SECRET)) fbMissing.push("APP_SECRET");
  if (!hasValue(env.META_VERIFY_TOKEN)) fbMissing.push("META_VERIFY_TOKEN");
  if (!hasValue(env.PAGE_ACCESS_TOKEN)) fbMissing.push("PAGE_ACCESS_TOKEN");
  const fbCard: ChannelConnectionCard = {
    id: "messenger",
    name: "Facebook Messenger (Meta)",
    badge: "META",
    description: "Atención de mensajes en tu página de Facebook con la API oficial de Meta.",
    accentHex: "#0084FF",
    icon: "messages-square",
    connected: fbMissing.length === 0,
    missingSecrets: fbMissing,
    setupHint: "En Meta Developers → Messenger → Webhooks: vincula tu página y suscribe messages.",
    snippetLabel: "Webhook",
    snippetValue: `${cleanBase}/webhooks/meta`,
  };

  const channels = [webCard, waCard, igCard, fbCard, tgCard];

  // Servicios complementarios
  const hasLlmKey =
    hasValue(cfg.llmApiKey) ||
    hasValue(env.OPENAI_API_KEY) ||
    hasValue(env.ANTHROPIC_API_KEY) ||
    hasValue(env.GOOGLE_API_KEY);
  const llmMissing = hasLlmKey ? [] : ["OPENAI_API_KEY (o ANTHROPIC_API_KEY / GOOGLE_API_KEY)"];

  const ownerChannels: string[] = [];
  if (hasValue(env.TELEGRAM_BOT_TOKEN) && hasValue(env.OWNER_TELEGRAM_CHAT_ID)) {
    ownerChannels.push("Telegram");
  }
  if (
    hasValue(env.WHATSAPP_ACCESS_TOKEN) &&
    hasValue(env.WHATSAPP_PHONE_NUMBER_ID) &&
    hasValue(env.OWNER_WA_NUMBER)
  ) {
    ownerChannels.push("WhatsApp");
  }
  if (hasValue(env.RESEND_API_KEY) && hasValue(env.OWNER_EMAIL)) {
    ownerChannels.push("Email");
  }

  const kbVectorConnected = Boolean(env.KB && env.AI);

  const services: ServiceStatusItem[] = [
    {
      name: "Motor de IA (Chat Completions)",
      connected: hasLlmKey,
      detail: hasLlmKey
        ? `Activo · ${cfg.llmProvider} (${cfg.llmModel || "modelo por defecto"})`
        : "Sin API key configurada para responder conversaciones.",
      missing: llmMissing,
    },
    {
      name: "Alertas al dueño (Reservas / Pedidos / Handoff)",
      connected: ownerChannels.length > 0,
      detail:
        ownerChannels.length > 0
          ? `Notificando por: ${ownerChannels.join(", ")}`
          : "Opcional: no hay canal de aviso al dueño configurado.",
      missing:
        ownerChannels.length > 0
          ? []
          : ["OWNER_TELEGRAM_CHAT_ID", "OWNER_WA_NUMBER", "RESEND_API_KEY + OWNER_EMAIL"],
    },
    {
      name: "Base de Conocimiento (Vectorize + Workers AI)",
      connected: kbVectorConnected,
      detail: kbVectorConnected
        ? "Conectado a Vectorize (768 dims) + Workers AI."
        : "Modo local: búsqueda por texto en D1 (Vectorize/AI no disponible en este entorno).",
      missing: kbVectorConnected ? [] : [],
    },
  ];

  return {
    channels,
    services,
    connectedCount: channels.filter((c) => c.connected).length,
    totalChannels: channels.length,
  };
}

function renderChannelLogo(id: ChannelConnectionCard["id"]): string {
  switch (id) {
    case "whatsapp":
      return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-sm" style="background:#25D366;" aria-hidden="true">
        <svg viewBox="0 0 32 32" class="w-5 h-5" fill="none">
          <path fill="#ffffff" fill-rule="evenodd" clip-rule="evenodd" d="M16 4C9.37 4 4 9.37 4 16c0 2.12.55 4.19 1.6 6.02L4.4 27.6l5.74-1.5A11.94 11.94 0 0 0 16 28c6.63 0 12-5.37 12-12S22.63 4 16 4Zm0 21.82c-1.8 0-3.57-.48-5.11-1.39l-.37-.22-3.4.89.91-3.32-.24-.38A9.77 9.77 0 0 1 6.18 16c0-5.41 4.41-9.82 9.82-9.82 5.41 0 9.82 4.41 9.82 9.82 0 5.41-4.41 9.82-9.82 9.82Zm5.39-7.36c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.47-1.75-1.64-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z"/>
        </svg>
      </div>`;
    case "telegram":
      return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-sm" style="background:linear-gradient(180deg,#37AEE2 0%,#1E96C8 100%);" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none">
          <path fill="#ffffff" d="M20.665 3.717 2.935 10.554c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701h-.002l.002.001-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434Z"/>
        </svg>
      </div>`;
    case "instagram":
      return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-sm" style="background:linear-gradient(45deg,#f09433 0%,#e6683c 25%,#dc2743 50%,#cc2366 75%,#bc1888 100%);" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="5"/>
          <circle cx="12" cy="12" r="4"/>
          <circle cx="17.5" cy="6.5" r="1.2" fill="#ffffff" stroke="none"/>
        </svg>
      </div>`;
    case "messenger":
      return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-sm" style="background:linear-gradient(135deg,#00B2FF 0%,#006AFF 100%);" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none">
          <path fill="#ffffff" d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.61.93 1.12.7l1.98-.87c.17-.08.36-.09.54-.04.92.25 1.9.39 2.9.39 5.64 0 10-4.13 10-9.7C22 6.13 17.64 2 12 2Zm1.02 12.97-2.55-2.72-4.97 2.72 5.47-5.8 2.61 2.72 4.91-2.72-5.47 5.8Z"/>
        </svg>
      </div>`;
    case "web":
      return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-sm" style="background:linear-gradient(135deg,#f97316 0%,#ea580c 100%);" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="9"/>
          <path d="M3.6 9h16.8M3.6 15h16.8"/>
          <path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>
        </svg>
      </div>`;
  }
}

export function renderConnectionsView(data: ConnectionsSummary): string {
  const cardsHtml = data.channels
    .map((ch) => {
      const statusBadge = ch.connected
        ? `<span class="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
             <span class="w-2 h-2 rounded-full bg-emerald-400"></span>Conectado
           </span>`
        : `<span class="inline-flex items-center gap-1.5 text-xs font-medium text-stone-400">
             <span class="w-2 h-2 rounded-full bg-stone-500"></span>Sin conectar
           </span>`;

      const borderStyle = ch.connected
        ? `border-color: color-mix(in srgb, ${ch.accentHex} 45%, #292524); box-shadow: inset 0 -24px 36px -28px ${ch.accentHex}55;`
        : "";

      const missingHtml =
        !ch.connected && ch.missingSecrets.length > 0
          ? `<div class="mt-3 p-3 rounded-lg bg-red-950/40 border border-red-800/50 text-xs">
               <div class="font-semibold text-red-300 mb-1">Falta configurar:</div>
               <div class="font-mono text-red-200 leading-relaxed">${escapeHtml(ch.missingSecrets.join(", "))}</div>
               <div class="text-stone-300 mt-1.5">${escapeHtml(ch.setupHint)}</div>
             </div>`
          : `<p class="text-xs text-stone-400 mt-3 leading-relaxed">${escapeHtml(ch.setupHint)}</p>`;

      const extraNoteHtml = ch.extraNote
        ? `<p class="text-[11px] text-stone-500 mt-2">${escapeHtml(ch.extraNote)}</p>`
        : "";

      const encodedSnippet = escapeHtml(ch.snippetValue);

      return `<div class="bg-stone-900 border border-stone-800 rounded-xl p-5 flex flex-col justify-between transition" style="${borderStyle}">
        <div>
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              ${renderChannelLogo(ch.id)}
              <div class="min-w-0">
                <h2 class="font-semibold text-sm text-stone-100 leading-snug">${escapeHtml(ch.name)}<span class="inline-block align-middle ml-1.5 text-[10px] font-mono font-normal uppercase px-1.5 py-0.5 leading-none rounded bg-stone-800 text-stone-300 border border-stone-700">${escapeHtml(ch.badge)}</span></h2>
              </div>
            </div>
            <div class="shrink-0">${statusBadge}</div>
          </div>

          <p class="text-xs text-stone-300 mt-3 leading-relaxed">${escapeHtml(ch.description)}</p>
          ${missingHtml}
        </div>

        <div class="mt-4 pt-3 border-t border-stone-800/80">
          <div class="text-[10px] uppercase tracking-wider text-stone-400 font-mono mb-1.5">${escapeHtml(ch.snippetLabel)}</div>
          <div class="flex items-stretch gap-2">
            <code class="flex-1 bg-stone-950 border border-stone-800 rounded-lg px-2.5 py-2 text-xs font-mono text-stone-200 break-all select-all">${encodedSnippet}</code>
            <button type="button" data-copy="${encodedSnippet}" onclick="copyConnSnippet(this)"
              class="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-200 shrink-0 cursor-pointer transition">
              Copiar
            </button>
          </div>
          ${extraNoteHtml}
        </div>
      </div>`;
    })
    .join("");

  const servicesHtml = data.services
    .map((s) => {
      const dot = s.connected ? "bg-emerald-400" : "bg-amber-400";
      const label = s.connected ? "Listo" : "Pendiente";
      const labelCls = s.connected ? "text-emerald-400" : "text-amber-300";
      return `<div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-semibold text-stone-100">${escapeHtml(s.name)}</span>
          <span class="inline-flex items-center gap-1.5 text-xs ${labelCls}">
            <span class="w-1.5 h-1.5 rounded-full ${dot}"></span>${label}
          </span>
        </div>
        <p class="text-xs text-stone-400 mt-1.5">${escapeHtml(s.detail)}</p>
        ${
          s.missing.length > 0
            ? `<div class="mt-2 text-[11px] font-mono text-amber-300/90">Variables: ${escapeHtml(s.missing.join(" · "))}</div>`
            : ""
        }
      </div>`;
    })
    .join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div>
        <h1 class="text-2xl font-bold">Conexiones</h1>
        <p class="text-sm text-stone-400 mt-1">
          Conecta los canales donde están tus clientes. Cuando un canal queda listo, su tarjeta se enciende.
          Los secretos se cargan con <code class="font-mono text-stone-200 bg-stone-900 px-1.5 py-0.5 rounded border border-stone-800">wrangler secret put NOMBRE</code>.
        </p>
      </div>
      <div class="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-200">
        <span class="text-emerald-400 font-bold">${data.connectedCount}</span> / ${data.totalChannels} canales conectados
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 mb-8">
      ${cardsHtml}
    </div>

    <div class="mb-3">
      <h2 class="text-base font-semibold text-stone-200">Servicios y notificaciones</h2>
      <p class="text-xs text-stone-400">Estado del motor de IA, avisos al dueño y base de conocimiento.</p>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      ${servicesHtml}
    </div>

    <script>
      async function copyConnSnippet(btn) {
        const text = btn.getAttribute("data-copy") || "";
        try {
          await navigator.clipboard.writeText(text);
          const orig = btn.textContent;
          btn.textContent = "¡Copiado!";
          btn.classList.add("text-emerald-300", "border-emerald-500/50");
          setTimeout(() => {
            btn.textContent = orig;
            btn.classList.remove("text-emerald-300", "border-emerald-500/50");
          }, 1500);
        } catch {
          // fallback silencioso
        }
      }
    </script>
  `;
}
