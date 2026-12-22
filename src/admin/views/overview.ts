import { escapeHtml } from "../../public/privacy";
import {
  PLAN_LABELS,
  normalizePlan,
  planAllowsSection,
  planBadge,
  sectionMinPlan,
  type PlanId,
} from "../../plans";

export interface OverviewStats {
  conversationsToday: number;
  leadsTotal: number;
  openTickets: number;
  ordersToday: number;
  pendingOrders: number;
  pendingOculta: number;
  pendingLocal: number;
  reservationsForToday: number;
  guestsForToday: number;
  activeMenuCount: number;
  outOfStockCount: number;
  freeTables: number;
  occupiedTables: number;
  totalTables: number;
  recentTickets: { id: string; conversation_id: string; reason: string; created_at: number }[];
  /** Secciones visibles para el usuario actual (si no se indica, se asumen todas). */
  allowed?: (section: string) => boolean;
  /** Plan del restaurante: las tarjetas de secciones no incluidas salen bloqueadas. */
  plan?: PlanId;
}

interface OverviewCard {
  label: string;
  val: string;
  sub: string;
  icon: string;
  accent: string;
  href: string;
  section: string;
  highlight?: boolean;
}

export function renderOverviewView(stats: OverviewStats): string {
  const can = stats.allowed ?? (() => true);
  const plan = normalizePlan(stats.plan);

  const cards: OverviewCard[] = [
    {
      label: "Pedidos pendientes",
      val: String(stats.pendingOrders),
      sub: `Domicilio ${stats.pendingOculta} · Local ${stats.pendingLocal}`,
      icon: "clock-alert",
      accent: "text-orange-400 bg-orange-500/15 border-orange-500/30",
      href: "/admin/orders",
      section: "orders",
      highlight: stats.pendingOrders > 0,
    },
    {
      label: "Mesas libres",
      val: stats.totalTables > 0 ? `${stats.freeTables}/${stats.totalTables}` : "0",
      sub: stats.totalTables > 0 ? `${stats.occupiedTables} ocupadas o reservadas` : "Sin mesas registradas",
      icon: "armchair",
      accent: "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
      href: "/admin/tables",
      section: "tables",
    },
    {
      label: "Reservas para hoy",
      val: String(stats.reservationsForToday),
      sub: `${stats.guestsForToday} comensal(es) esperados`,
      icon: "calendar-check",
      accent: "text-sky-400 bg-sky-500/15 border-sky-500/30",
      href: "/admin/reservations",
      section: "reservations",
    },
    {
      label: "Tickets abiertos",
      val: String(stats.openTickets),
      sub: "Esperando atención humana",
      icon: "user-check",
      accent: "text-rose-400 bg-rose-500/15 border-rose-500/30",
      href: "/admin/conversations",
      section: "conversations",
      highlight: stats.openTickets > 0,
    },
    {
      label: "Pedidos hoy",
      val: String(stats.ordersToday),
      sub: "Últimas 24h",
      icon: "shopping-bag",
      accent: "text-amber-400 bg-amber-500/15 border-amber-500/30",
      href: "/admin/orders",
      section: "orders",
    },
    {
      label: "Conversaciones hoy",
      val: String(stats.conversationsToday),
      sub: "Últimas 24h",
      icon: "messages-square",
      accent: "text-violet-400 bg-violet-500/15 border-violet-500/30",
      href: "/admin/conversations",
      section: "conversations",
    },
    {
      label: "Platos disponibles",
      val: String(stats.activeMenuCount),
      sub: stats.outOfStockCount > 0 ? `${stats.outOfStockCount} agotado(s)` : "Todo el menú disponible",
      icon: "utensils",
      accent: "text-lime-400 bg-lime-500/15 border-lime-500/30",
      href: "/admin/menu",
      section: "menu",
    },
    {
      label: "Leads registrados",
      val: String(stats.leadsTotal),
      sub: "Total histórico",
      icon: "users",
      accent: "text-stone-300 bg-stone-700/40 border-stone-600/40",
      href: "/admin/conversations",
      section: "conversations",
    },
  ];

  const cardsHtml = cards
    .map((c) => {
      const required = sectionMinPlan(c.section);
      const lockedByPlan = !planAllowsSection(plan, c.section);
      if (lockedByPlan) {
        const requiredLabel = PLAN_LABELS[required ?? "pro"];
        const badge = planBadge(required);
        const badgeCls =
          badge === "Plus"
            ? "bg-[#00d9ff]/20 text-[#5ceeff] border-[#00d9ff]/40"
            : "bg-orange-500/20 text-orange-300 border-orange-500/40";
        return `<div class="bg-stone-900 border border-stone-800 rounded-xl p-4 flex items-start justify-between gap-3 opacity-80">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 text-xs text-stone-400 min-w-0">
              <span class="truncate">${escapeHtml(c.label)}</span>
              ${badge ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none border shrink-0 ${badgeCls}">${badge}</span>` : ""}
            </div>
            <div class="text-2xl font-bold text-stone-500 mt-1">00</div>
            <div class="text-xs text-stone-500 mt-1 truncate">Disponible en Plan ${escapeHtml(requiredLabel)}</div>
          </div>
          <div class="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 bg-stone-800/60 border-stone-700 text-stone-400">
            <i data-lucide="lock" class="w-4 h-4"></i>
          </div>
        </div>`;
      }

      const linkable = can(c.section);
      const tag = linkable ? "a" : "div";
      const hrefAttr = linkable ? ` href="${c.href}"` : "";
      const border = c.highlight ? "border-orange-500/50" : "border-stone-800";
      return `<${tag}${hrefAttr} class="bg-stone-900 border ${border} rounded-xl p-4 flex items-start justify-between gap-3 ${linkable ? "hover:border-stone-600 transition" : ""}">
        <div class="min-w-0">
          <div class="text-xs text-stone-400 truncate">${escapeHtml(c.label)}</div>
          <div class="text-2xl font-bold text-stone-100 mt-1">${escapeHtml(c.val)}</div>
          <div class="text-xs text-stone-500 mt-1 truncate">${escapeHtml(c.sub)}</div>
        </div>
        <div class="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${c.accent}">
          <i data-lucide="${c.icon}" class="w-4 h-4"></i>
        </div>
      </${tag}>`;
    })
    .join("");

  const canChats = can("conversations");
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
                ${
                  canChats
                    ? `<a href="/admin/conversations?id=${encodeURIComponent(t.conversation_id)}" class="text-xs px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200">Ver chat</a>`
                    : ""
                }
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
      ${
        can("menu")
          ? `<div class="flex gap-2">
              <a href="/admin/menu" class="px-3 py-2 rounded-lg bg-orange-600/15 hover:bg-orange-600 border border-orange-500/40 hover:border-orange-500 text-sm font-semibold text-orange-700 hover:text-white transition">Gestionar Menú</a>
            </div>`
          : ""
      }
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
      ${cardsHtml}
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl p-5">
      <h2 class="text-base font-semibold mb-3">Tickets pendientes de atención humana</h2>
      ${ticketsHtml}
    </div>
  `;
}
