import { escapeHtml } from "../../public/privacy";
import { parseMetadata, type ConversationRow } from "../../db/conversations";
import type { MessageRow } from "../../db/messages";

interface ChannelPillConfig {
  id: string;
  label: string;
  activeStyle: string;
  badgeStyle: string;
  /** Estilo de la burbuja del bot: hereda el color del canal. */
  bubbleStyle: string;
}

const CHANNEL_PILLS: ChannelPillConfig[] = [
  {
    id: "all",
    label: "Todos",
    activeStyle: "background:#ea580c; border-color:#f97316; color:#ffffff;",
    badgeStyle: "background:#44403c; color:#e7e5e4;",
    bubbleStyle: "background:rgba(234,88,12,0.18); border:1px solid rgba(249,115,22,0.35); color:#ffedd5;",
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    activeStyle: "background:#1ea851; border-color:#25D366; color:#ffffff;",
    badgeStyle: "background:rgba(37,211,102,0.18); color:#86efac; border:1px solid rgba(37,211,102,0.4);",
    bubbleStyle: "background:rgba(37,211,102,0.16); border:1px solid rgba(37,211,102,0.45); color:#e9fff1;",
  },
  {
    id: "messenger",
    label: "Messenger",
    activeStyle: "background:linear-gradient(135deg,#00B2FF 0%,#006AFF 100%); border-color:#0084FF; color:#ffffff;",
    badgeStyle: "background:rgba(0,132,255,0.2); color:#93c5fd; border:1px solid rgba(0,132,255,0.45);",
    bubbleStyle: "background:linear-gradient(135deg,rgba(0,178,255,0.22) 0%,rgba(0,106,255,0.22) 100%); border:1px solid rgba(0,132,255,0.5); color:#eaf4ff;",
  },
  {
    id: "instagram",
    label: "Instagram",
    activeStyle: "background:linear-gradient(45deg,#f09433 0%,#e6683c 25%,#dc2743 50%,#cc2366 75%,#bc1888 100%); border-color:#E1306C; color:#ffffff;",
    badgeStyle: "background:rgba(225,48,108,0.2); color:#f9a8d4; border:1px solid rgba(225,48,108,0.45);",
    bubbleStyle: "background:linear-gradient(45deg,rgba(240,148,51,0.24) 0%,rgba(230,104,60,0.24) 25%,rgba(220,39,67,0.24) 50%,rgba(204,35,102,0.24) 75%,rgba(188,24,136,0.24) 100%); border:1px solid rgba(225,48,108,0.55); color:#ffe4f0;",
  },
  {
    id: "telegram",
    label: "Telegram",
    activeStyle: "background:#26A5E4; border-color:#37AEE2; color:#ffffff;",
    badgeStyle: "background:rgba(38,165,228,0.2); color:#7dd3fc; border:1px solid rgba(38,165,228,0.45);",
    bubbleStyle: "background:rgba(38,165,228,0.18); border:1px solid rgba(38,165,228,0.5); color:#e6f7ff;",
  },
  {
    id: "web",
    label: "Web",
    activeStyle: "background:#7c3aed; border-color:#8b5cf6; color:#ffffff;",
    badgeStyle: "background:rgba(124,58,237,0.2); color:#c4b5fd; border:1px solid rgba(124,58,237,0.45);",
    bubbleStyle: "background:rgba(124,58,237,0.2); border:1px solid rgba(139,92,246,0.5); color:#f3e8ff;",
  },
];

const CHANNEL_STYLE_BY_ID = new Map(CHANNEL_PILLS.map((p) => [p.id, p]));

export function renderConversationsView(opts: {
  conversations: ConversationRow[];
  selected: ConversationRow | null;
  messages: MessageRow[];
  channelFilter: string;
}): string {
  const now = Date.now();
  const listHtml =
    opts.conversations.length === 0
      ? `<div class="p-4 text-sm text-stone-400">Aún no hay chats.</div>`
      : opts.conversations
          .map((c) => {
            const active = opts.selected?.id === c.id;
            const paused = Boolean(c.paused_until && c.paused_until > now);
            const meta = parseMetadata(c.metadata);
            const tags = (meta.tags ?? []).slice(0, 3);
            const chCfg = CHANNEL_STYLE_BY_ID.get(c.channel);
            const badgeStyle = chCfg?.badgeStyle || "background:#44403c; color:#e7e5e4;";
            return `<a href="/admin/conversations?id=${encodeURIComponent(c.id)}&channel=${encodeURIComponent(opts.channelFilter)}"
              class="block p-3 border-b border-stone-800 hover:bg-stone-800/60 transition ${active ? "bg-stone-800" : ""}">
              <div class="flex items-center justify-between gap-2">
                <span class="font-medium text-sm text-stone-100 truncate">${escapeHtml(c.display_name || c.channel_user_id)}</span>
                <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" style="${badgeStyle}">${escapeHtml(chCfg?.label || c.channel)}</span>
              </div>
              <div class="flex items-center justify-between mt-1 text-xs text-stone-400">
                <span>${new Date(c.last_message_at).toLocaleString("es-CO")}</span>
                ${paused ? `<span class="text-amber-400 font-medium">Pausado</span>` : ""}
              </div>
              ${
                tags.length > 0
                  ? `<div class="flex flex-wrap gap-1 mt-1.5">${tags
                      .map((t) => `<span class="text-[10px] px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-300">${escapeHtml(t)}</span>`)
                      .join("")}</div>`
                  : ""
              }
            </a>`;
          })
          .join("");

  let threadHtml = `<div class="p-8 text-center text-stone-400 text-sm">Selecciona un chat para ver el hilo.</div>`;
  if (opts.selected) {
    const sel = opts.selected;
    const isPaused = Boolean(sel.paused_until && sel.paused_until > now);
    const meta = parseMetadata(sel.metadata);
    const tagsStr = (meta.tags ?? []).join(", ");
    const channelCfg = CHANNEL_STYLE_BY_ID.get(sel.channel);
    const botBubbleStyle =
      channelCfg?.bubbleStyle ||
      "background:rgba(234,88,12,0.18); border:1px solid rgba(249,115,22,0.35); color:#ffedd5;";
    const channelBadge = channelCfg
      ? `<span class="text-[10px] px-1.5 py-0.5 rounded font-medium" style="${channelCfg.badgeStyle}">${escapeHtml(channelCfg.label)}</span>`
      : "";

    const bubbles = opts.messages
      .map((m) => {
        const isClient = m.role === "user";
        const isOwner = m.role === "owner";
        const isBot = !isClient && !isOwner;
        const align = isClient ? "justify-start" : "justify-end";
        const bubbleClass = isClient
          ? "bg-stone-800 text-stone-100"
          : isOwner
            ? "bg-emerald-900/60 border border-emerald-600/40 text-emerald-100"
            : "";
        const bubbleStyle = isBot ? ` style="${botBubbleStyle}"` : "";
        const roleLabel = isClient ? "Cliente" : isOwner ? "Humano" : `Bot (${m.model_used || "IA"})`;
        return `<div class="flex ${align}">
          <div class="max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm ${bubbleClass}"${bubbleStyle}>
            <div class="flex items-center gap-1.5 text-[11px] mb-1">
              <span class="opacity-70">${escapeHtml(roleLabel)} · ${new Date(m.created_at).toLocaleTimeString("es-CO")}</span>
              ${isBot ? channelBadge : ""}
            </div>
            <div class="whitespace-pre-wrap">${escapeHtml(m.content)}</div>
          </div>
        </div>`;
      })
      .join("");

    threadHtml = `
      <div class="p-4 border-b border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="font-semibold text-stone-100">${escapeHtml(sel.display_name || sel.channel_user_id)}</div>
          <div class="flex flex-wrap items-center gap-1.5 text-xs text-stone-400">
            <span>Canal:</span>
            ${channelBadge || `<span>${escapeHtml(sel.channel)}</span>`}
            <span>· ID: ${escapeHtml(sel.channel_user_id)} ${sel.no_followup ? "· Opt-out activo" : ""}</span>
          </div>
        </div>
        <div class="flex items-center gap-2">
          ${
            isPaused
              ? `<form method="POST" action="/admin/conversations/${encodeURIComponent(sel.id)}/resume">
                  <button class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white">Devolver al bot</button>
                </form>`
              : `<form method="POST" action="/admin/conversations/${encodeURIComponent(sel.id)}/pause">
                  <button class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-medium text-white">Pausar bot (60m)</button>
                </form>`
          }
        </div>
      </div>

      <div class="px-4 py-2 border-b border-stone-800 bg-stone-900/50">
        <form method="POST" action="/admin/conversations/${encodeURIComponent(sel.id)}/tags" class="flex items-center gap-2">
          <span class="text-xs text-stone-400">Etiquetas:</span>
          <input name="tags" value="${escapeHtml(tagsStr)}" placeholder="vip, domicilio, alergia..." class="flex-1 bg-stone-950 border border-stone-700 rounded px-2.5 py-1 text-xs text-stone-100" />
          <button class="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-xs">Guardar</button>
        </form>
      </div>

      <div class="flex-1 overflow-y-auto p-4 space-y-3 max-h-[520px]">
        ${bubbles || '<p class="text-sm text-stone-500">Sin mensajes todavía.</p>'}
      </div>

      <form method="POST" action="/admin/conversations/${encodeURIComponent(sel.id)}/reply" class="p-3 border-t border-stone-800 flex gap-2">
        <input name="text" required placeholder="Responder como humano (pausa el bot automáticamente)..." class="flex-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm text-stone-100" />
        <button class="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-sm font-medium text-white">Enviar</button>
      </form>
    `;
  }

  const filtersHtml = CHANNEL_PILLS.map((ch) => {
    const isSelected = opts.channelFilter === ch.id;
    return `<a href="/admin/conversations?channel=${ch.id}"
      class="px-3 py-1.5 rounded-lg border font-medium transition ${
        isSelected ? "shadow-sm" : "bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700"
      }"
      ${isSelected ? `style="${ch.activeStyle}"` : ""}>${escapeHtml(ch.label)}</a>`;
  }).join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      <h1 class="text-2xl font-bold">Chats</h1>
      <div class="flex flex-wrap gap-1.5 text-xs">
        ${filtersHtml}
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 bg-stone-900 border border-stone-800 rounded-xl overflow-hidden min-h-[600px]">
      <div class="border-b lg:border-b-0 lg:border-r border-stone-800 overflow-y-auto max-h-[680px]">
        ${listHtml}
      </div>
      <div class="lg:col-span-2 flex flex-col">
        ${threadHtml}
      </div>
    </div>
  `;
}
