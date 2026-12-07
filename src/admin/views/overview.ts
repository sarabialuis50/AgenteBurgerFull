import { escapeHtml } from "../../public/privacy";
import type { WhatsAppUsageStats } from "../../whatsappUsage";

export interface OverviewStats {
  conversationsToday: number;
  leadsTotal: number;
  openTickets: number;
  reservationsToday: number;
  ordersToday: number;
  iaCostTodayUsd: number;
  activeMenuCount: number;
  whatsapp: WhatsAppUsageStats;
  recentTickets: { id: string; conversation_id: string; reason: string; created_at: number }[];
}

export function renderOverviewView(stats: OverviewStats): string {
  const cards = [
    { label: "Conversaciones hoy", val: String(stats.conversationsToday), sub: "Últimas 24h" },
    { label: "Leads registrados", val: String(stats.leadsTotal), sub: "Total histórico" },
    { label: "Tickets abiertos", val: String(stats.openTickets), sub: "Handoff humano" },
    { label: "Costo IA del día", val: `$${stats.iaCostTodayUsd.toFixed(4)}`, sub: "USD estimado" },
    { label: "Pedidos hoy", val: String(stats.ordersToday), sub: "Últimas 24h" },
    { label: "Reservas hoy", val: String(stats.reservationsToday), sub: "Últimas 24h" },
    { label: "Platos disponibles", val: String(stats.activeMenuCount), sub: "Activos en menú" },
  ];

  const cardsHtml = cards
    .map(
      (c) => `<div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">${escapeHtml(c.label)}</div>
        <div class="text-2xl font-bold text-stone-100 mt-1">${escapeHtml(c.val)}</div>
        <div class="text-xs text-stone-500 mt-1">${escapeHtml(c.sub)}</div>
      </div>`,
    )
    .join("");

  const wa = stats.whatsapp;
  const pctUsed =
    wa.freeLimit > 0
      ? Math.min(100, Math.round((wa.usedMonth / wa.freeLimit) * 100))
      : 100;
  const overLimit = wa.freeRemaining === 0;

  const waCardHtml = `
    <div class="bg-stone-900 border ${overLimit ? "border-amber-500/50" : "border-stone-800"} rounded-xl p-4 flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs text-stone-400 truncate">WhatsApp (mes)</span>
          <span class="whitespace-nowrap shrink-0 text-[9px] leading-none px-1.5 py-0.5 rounded font-mono ${
            overLimit
              ? "bg-amber-500/15 text-amber-300 border border-amber-500/40"
              : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
          }">${overLimit ? "Cuota agotada" : "Gratis activos"}</span>
        </div>

        ${
          overLimit
            ? `<div class="flex items-baseline gap-2 mt-1 flex-wrap">
                 <span class="text-2xl font-bold text-stone-400">0 gratis</span>
                 <span class="text-base font-bold text-amber-400">+${wa.overageMonth.toLocaleString("es-CO")} cobrados</span>
               </div>`
            : `<div class="flex items-baseline gap-1.5 mt-1">
                 <span class="text-2xl font-bold text-emerald-400">${wa.freeRemaining.toLocaleString("es-CO")}</span>
                 <span class="text-[11px] text-stone-400 whitespace-nowrap">de ${wa.freeLimit.toLocaleString("es-CO")} gratis</span>
               </div>`
        }
      </div>

      <div class="mt-1.5">
        <div class="w-full h-1 bg-stone-800 rounded-full overflow-hidden mb-1">
          <div class="h-full ${overLimit ? "bg-amber-400" : "bg-emerald-400"}" style="width:${pctUsed}%"></div>
        </div>
        <div class="text-[11px] text-stone-500 flex items-center justify-between gap-2">
          <span>Consumidos: ${wa.usedMonth.toLocaleString("es-CO")}</span>
          ${
            overLimit
              ? `<span class="text-amber-300 font-mono">$${wa.monthCostUsd.toFixed(4)}</span>`
              : `<span>Extra: $0.00</span>`
          }
        </div>
      </div>
    </div>
  `;

  const ticketsHtml =
    stats.recentTickets.length === 0
      ? `<p class="text-sm text-stone-400">No hay tickets abiertos.</p>`
      : stats.recentTickets
          .map(
            (t) => `<div class="flex items-center justify-between py-2.5 border-b border-stone-800 last:border-0">
              <div>
                <div class="text-sm font-medium text-stone-200">${escapeHtml(t.reason)}</div>
                <div class="text-xs text-stone-400">${new Date(t.created_at).toLocaleString("es-CO")}</div>
              </div>
              <div class="flex items-center gap-2">
                <a href="/admin/conversations?id=${encodeURIComponent(t.conversation_id)}" class="text-xs px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200">Ver chat</a>
                <form method="POST" action="/admin/tickets/${encodeURIComponent(t.id)}/resolve">
                  <button class="text-xs px-2.5 py-1 rounded bg-emerald-600/20 text-emerald-300 border border-emerald-600/40 hover:bg-emerald-600/30">Resolver</button>
                </form>
              </div>
            </div>`,
          )
          .join("");

  return `
    <div class="flex items-center justify-between mb-6">
      <div>
        <h1 class="text-2xl font-bold">Resumen del Restaurante</h1>
        <p class="text-sm text-stone-400">Estado operativo en tiempo real</p>
      </div>
      <div class="flex gap-2">
        <a href="/admin/menu" class="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-sm font-medium text-white">Gestionar Menú</a>
      </div>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
      ${cardsHtml}
      ${waCardHtml}
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl p-5">
      <h2 class="text-base font-semibold mb-3">Tickets pendientes de atención humana</h2>
      ${ticketsHtml}
    </div>
  `;
}
