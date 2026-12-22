import { escapeHtml } from "../../public/privacy";
import { normalizePlan, planAllowsSection, type PlanId } from "../../plans";
import {
  formatMoneyCop,
  type AiAnalyticsData,
  type BiKitchenFilter,
  type BiPeriod,
  type BiTab,
} from "../aiAnalytics";

export const AI_ANALYTICS_HEAD = `<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js"></script>`;

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function statusBadgeHtml(status: string): string {
  const s = (status || "nuevo").toLowerCase();
  const map: Record<string, { label: string; cls: string }> = {
    nuevo: { label: "Nuevo", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
    pendiente: { label: "Pendiente", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
    confirmado: { label: "Confirmado", cls: "bg-blue-500/15 text-blue-300 border-blue-500/30" },
    preparando: { label: "Preparando", cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30" },
    en_preparacion: { label: "Preparando", cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30" },
    listo: { label: "Listo", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
    enviado: { label: "Enviado", cls: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
    entregado: { label: "Entregado", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" },
    cancelado: { label: "Cancelado", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  };
  const cfg = map[s] ?? { label: status, cls: "bg-stone-800 text-stone-300 border-stone-700" };
  return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${cfg.cls}">${escapeHtml(cfg.label)}</span>`;
}

function deliveryLabel(dt: string): string {
  if (dt === "mesa") return "En Mesa";
  if (dt === "recoger") return "Para Recoger";
  return "Domicilio";
}

function originLabel(ch: string): string {
  const map: Record<string, string> = {
    whatsapp: "WhatsApp",
    instagram: "Instagram",
    messenger: "Messenger",
    telegram: "Telegram",
    web: "Widget Web",
    qr_mesa: "QR en Mesa",
    directo: "Directo",
  };
  return map[ch.toLowerCase()] ?? ch.toUpperCase();
}

function kpiCard(opts: {
  title: string;
  value: string;
  subtitle: string;
  icon: string;
  iconBg: string;
  locked?: boolean;
  badge?: "Pro" | "Plus";
}): string {
  if (opts.locked) {
    const badge = opts.badge ?? "Pro";
    return `<div class="bg-stone-900 border border-stone-800 rounded-2xl p-4 flex items-start justify-between gap-3 opacity-80">
      <div class="min-w-0">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-[10px] font-bold uppercase tracking-wider text-stone-400 truncate">${escapeHtml(opts.title)}</span>
          <span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none border shrink-0 ${
            badge === "Plus"
              ? "bg-[#00d9ff]/20 text-[#5ceeff] border-[#00d9ff]/40"
              : "bg-orange-500/20 text-orange-300 border-orange-500/40"
          }">${badge}</span>
        </div>
        <div class="text-2xl font-bold text-stone-500 mt-1.5 font-mono truncate">00</div>
        <div class="text-[11px] text-stone-500 mt-1 truncate">Disponible en Plan ${badge === "Plus" ? "PLUS" : "PRO"}</div>
      </div>
      <div class="w-10 h-10 rounded-xl bg-stone-800/60 border border-stone-700 text-stone-400 flex items-center justify-center shrink-0">
        <i data-lucide="lock" class="w-5 h-5"></i>
      </div>
    </div>`;
  }
  return `<div class="bg-stone-900 border border-stone-800 rounded-2xl p-4 flex items-start justify-between gap-3 hover:border-stone-700 transition">
    <div class="min-w-0">
      <div class="text-[10px] font-bold uppercase tracking-wider text-stone-400">${escapeHtml(opts.title)}</div>
      <div class="text-2xl font-bold text-stone-100 mt-1.5 font-mono truncate">${escapeHtml(opts.value)}</div>
      <div class="text-[11px] text-stone-500 mt-1 truncate">${escapeHtml(opts.subtitle)}</div>
    </div>
    <div class="w-10 h-10 rounded-xl ${opts.iconBg} flex items-center justify-center shrink-0">
      <i data-lucide="${opts.icon}" class="w-5 h-5"></i>
    </div>
  </div>`;
}

export function renderAiAnalyticsView(
  data: AiAnalyticsData,
  activeTab: BiTab = "ejecutivo",
  plan?: PlanId,
): string {
  const fmt = (v: number) => formatMoneyCop(v, data.currency);
  const { kpis } = data;
  const tablesLocked = !planAllowsSection(normalizePlan(plan), "tables");

  const periods: { id: BiPeriod; label: string }[] = [
    { id: "today", label: "Hoy" },
    { id: "7d", label: "7 Días" },
    { id: "month", label: "Este Mes" },
    { id: "all", label: "Todo" },
  ];

  const kitchens: {
    id: BiKitchenFilter;
    label: string;
    activeCls: string;
    idleCls: string;
  }[] = [
    {
      id: "all",
      label: "Todas",
      activeCls: "bg-orange-600 border-orange-500 text-white font-bold shadow",
      idleCls: "bg-orange-500/10 border-orange-500/30 text-orange-200 hover:bg-orange-500/20",
    },
    {
      id: "cocina_oculta",
      label: "Domicilios",
      activeCls: "bg-amber-400 border-amber-300 text-stone-950 font-bold shadow",
      idleCls: "bg-amber-400/10 border-amber-400/40 text-amber-200 hover:bg-amber-400/20",
    },
    {
      id: "cocina_local",
      label: "Recoger",
      activeCls: "bg-emerald-600 border-emerald-500 text-white font-bold shadow",
      idleCls: "bg-emerald-500/10 border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/20",
    },
  ];

  const tabs: { id: BiTab; label: string; icon: string }[] = [
    { id: "ejecutivo", label: "Resumen Ejecutivo", icon: "trending-up" },
    { id: "contable", label: "Contabilidad y Caja", icon: "wallet" },
    { id: "rentabilidad", label: "Rentabilidad de Menú", icon: "utensils-crossed" },
    { id: "consultor", label: "Consultor & Asesor IA", icon: "sparkles" },
  ];

  const periodButtonsHtml = periods
    .map((p) => {
      const isActive = data.period === p.id;
      const cls = isActive
        ? "bg-orange-500 text-stone-950 font-bold shadow"
        : "text-stone-400 hover:text-stone-100 hover:bg-stone-800";
      return `<a href="/admin/ai-analytics?period=${p.id}&kitchen=${data.kitchenFilter}&tab=${activeTab}" data-period-link="${p.id}" class="flex-1 text-center px-3 py-1.5 rounded-lg text-[11px] uppercase tracking-wider transition whitespace-nowrap ${cls}">${p.label}</a>`;
    })
    .join("");

  const kitchenButtonsHtml = kitchens
    .map((k) => {
      const isActive = data.kitchenFilter === k.id;
      const cls = isActive ? k.activeCls : k.idleCls;
      return `<a href="/admin/ai-analytics?period=${data.period}&kitchen=${k.id}&tab=${activeTab}" data-kitchen-link="${k.id}" class="flex-1 text-center px-3 py-1.5 rounded-lg border text-[11px] uppercase tracking-wider transition whitespace-nowrap ${cls}">${k.label}</a>`;
    })
    .join("");

  const tabButtonsHtml = tabs
    .map((t) => {
      const isActive = activeTab === t.id;
      const cls = isActive
        ? "bg-orange-500/15 text-orange-400 border-orange-500/60 shadow-sm"
        : "bg-stone-900 text-stone-400 border-stone-800 hover:border-stone-700 hover:text-stone-200";
      return `<button type="button" data-bi-tab="${t.id}" class="bi-tab-btn w-full py-2.5 px-3 rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider border transition flex items-center justify-center gap-2 ${cls}">
        <i data-lucide="${t.icon}" class="w-4 h-4 shrink-0"></i>
        <span class="truncate">${escapeHtml(t.label)}</span>
      </button>`;
    })
    .join("");

  // Origin channels progress rows (social + QR en Mesa)
  const socialRowsHtml = data.socialChannels
    .map((ch) => {
      if (tablesLocked && ch.channel === "qr_mesa") {
        return `<div class="space-y-1.5 opacity-80">
          <div class="flex items-center justify-between text-xs gap-2">
            <span class="font-semibold text-stone-400 flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full bg-stone-600 shrink-0"></span>
              <span class="truncate">QR en Mesa</span>
              <span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none border bg-orange-500/20 text-orange-300 border-orange-500/40 shrink-0">Pro</span>
            </span>
            <span class="text-[11px] text-stone-500 shrink-0">Disponible en Plan PRO</span>
          </div>
        </div>`;
      }
      const barPct = Math.max(ch.percentRevenue, ch.orders > 0 || ch.conversations > 0 ? 6 : 0);
      const countText =
        ch.channel === "qr_mesa"
          ? `(${ch.orders} ped. QR)`
          : `(${ch.conversations} chats · ${ch.orders} ped.)`;
      return `<div class="space-y-1.5">
        <div class="flex items-center justify-between text-xs gap-2">
          <span class="font-semibold text-stone-200 flex items-center gap-2 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${ch.color}"></span>
            <span class="truncate">${escapeHtml(ch.label)}</span>
            <span class="text-[10px] text-stone-500 font-mono">${countText}</span>
          </span>
          <span class="font-mono font-bold text-stone-100 shrink-0">
            ${escapeHtml(fmt(ch.revenue))}
            <span class="text-[10px] text-stone-500 font-normal">(${ch.percentRevenue}%)</span>
          </span>
        </div>
        <div class="h-2 w-full bg-stone-800 rounded-full overflow-hidden">
          <div class="h-full rounded-full transition-all" style="width:${barPct}%;background-color:${ch.color}"></div>
        </div>
      </div>`;
    })
    .join("");

  // Service channels legend (sin "En Mesa" cuando el plan no incluye mesas)
  const visibleServiceChannels = tablesLocked
    ? data.serviceChannels.filter((sc) => sc.key !== "mesa")
    : data.serviceChannels;
  const serviceLegendHtml = visibleServiceChannels
    .map(
      (sc) => `<div class="flex items-center justify-between text-xs">
        <span class="font-medium text-stone-300 flex items-center gap-2">
          <span class="w-2.5 h-2.5 rounded-full" style="background-color:${sc.color}"></span>
          ${escapeHtml(sc.name)} <span class="text-stone-500">(${sc.orders})</span>
        </span>
        <span class="font-mono font-semibold text-stone-100">${escapeHtml(fmt(sc.amount))} (${sc.percent}%)</span>
      </div>`,
    )
    .join("");

  // Recent orders (top 5)
  const recentOrdersHtml =
    data.ledgerOrders.length === 0
      ? `<div class="py-10 text-center text-stone-500">
          <i data-lucide="shopping-bag" class="w-9 h-9 mx-auto mb-2 opacity-40"></i>
          <p class="text-xs font-medium">Sin pedidos en este período</p>
        </div>`
      : `<div class="divide-y divide-stone-800/80">
          ${data.ledgerOrders
            .slice(0, 4)
            .map((o) => {
              const stationTag =
                o.kitchenStation === "cocina_local"
                  ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-bold">${escapeHtml(o.tableName?.trim() || "Recoger")}</span>`
                  : `<span class="px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-300 text-[9px] font-bold">Domicilio</span>`;
              const qrTag =
                o.source === "qr_mesa"
                  ? `<span class="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 text-[9px] font-bold">QR</span>`
                  : "";
              return `<div class="flex items-center justify-between gap-2 p-3.5 hover:bg-stone-800/40 transition">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-semibold text-stone-100 truncate">${escapeHtml(o.customerName)}</span>
                    <span class="text-[10px] font-mono text-stone-500">#${escapeHtml(o.shortId)}</span>
                    ${stationTag}
                    ${qrTag}
                  </div>
                  <p class="text-[11px] text-stone-400 truncate mt-0.5">
                    ${o.itemsCount} ítem(s) · <span class="font-mono text-emerald-400">${escapeHtml(fmt(o.total))}</span> · ${escapeHtml(originLabel(o.socialChannel))} · ${escapeHtml(deliveryLabel(o.deliveryType))}
                  </p>
                </div>
                <div class="shrink-0">${statusBadgeHtml(o.status)}</div>
              </div>`;
            })
            .join("")}
        </div>`;

  // Top customers
  const topCustomersHtml =
    data.topCustomers.length === 0
      ? `<div class="py-10 text-center text-stone-500">
          <i data-lucide="users" class="w-9 h-9 mx-auto mb-2 opacity-40"></i>
          <p class="text-xs font-medium">Los clientes aparecen automáticamente al generar pedidos</p>
        </div>`
      : `<div class="flex-1 flex flex-col justify-between gap-2 p-3.5">
          ${data.topCustomers
            .slice(0, 5)
            .map((c) => {
              const lvlCls =
                c.level === "Oro"
                  ? "text-amber-400 bg-amber-500/15 border-amber-500/30"
                  : c.level === "Plata"
                    ? "text-stone-200 bg-stone-700/40 border-stone-600/40"
                    : "text-orange-300 bg-orange-500/15 border-orange-500/30";
              const initial = escapeHtml((c.name[0] || "C").toUpperCase());
              return `<div class="px-2.5 py-2 rounded-xl bg-stone-100/70 hover:bg-stone-800/40 border border-stone-800 flex items-center justify-between gap-2 transition">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="w-7 h-7 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300 font-bold text-xs flex items-center justify-center shrink-0">${initial}</div>
                  <div class="min-w-0">
                    <p class="text-xs font-semibold text-stone-100 truncate">${escapeHtml(c.name)}</p>
                    <p class="text-[10px] text-stone-400 truncate">
                      <span class="px-1.5 py-0.5 rounded border text-[9px] font-bold ${lvlCls}">${c.level}</span>
                      · ${escapeHtml(originLabel(c.channel))} · <span class="font-mono text-emerald-400">${escapeHtml(fmt(c.totalSpent))}</span>
                    </p>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-lg bg-stone-800 text-stone-300 text-[10px] font-mono font-bold shrink-0">${c.ordersCount} ped.</span>
              </div>`;
            })
            .join("")}
        </div>`;

  // Top dishes ranking
  const topDishesHtml =
    data.topDishes.length === 0
      ? `<div class="py-12 text-center text-stone-500 text-xs">
          Aún no hay ventas de platos registradas en este período para calcular el ranking.
        </div>`
      : `<div class="space-y-2.5">
          ${data.topDishes
            .map(
              (d, idx) => `<div class="p-3 rounded-xl bg-stone-950/60 border border-stone-800 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-7 h-7 rounded-lg bg-orange-500/15 border border-orange-500/40 text-orange-400 font-mono font-bold text-xs flex items-center justify-center shrink-0">#${idx + 1}</span>
                  <div class="min-w-0">
                    <p class="text-xs font-semibold text-stone-100 truncate">${escapeHtml(d.name)}</p>
                    <p class="text-[11px] text-stone-400 truncate">${escapeHtml(d.category)} · ${d.units} unidad(es) · ${d.sharePercent}% ingresos</p>
                  </div>
                </div>
                <span class="text-sm font-mono font-bold text-emerald-400 shrink-0">${escapeHtml(fmt(d.revenue))}</span>
              </div>`,
            )
            .join("")}
        </div>`;

  const outOfStockCardHtml =
    data.alerts.outOfStockCount > 0
      ? `<div class="mt-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <i data-lucide="alert-triangle" class="w-4 h-4"></i>
              Productos Agotados (${data.alerts.outOfStockCount})
            </span>
            <a href="/admin/menu" class="text-[11px] font-semibold text-amber-300 underline hover:text-amber-200">Ir a Menú →</a>
          </div>
          <p class="text-[11px] text-amber-200/80">${escapeHtml(data.alerts.outOfStockNames.join(", "))}</p>
        </div>`
      : `<div class="mt-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5">
          <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-400 shrink-0"></i>
          <span class="text-xs text-emerald-300">Todo el menú se encuentra disponible para venta en redes y canales digitales.</span>
        </div>`;

  // Alerts banner at bottom (only if there are real alerts)
  const alertsBannerHtml =
    data.alerts.outOfStockCount > 0 || data.alerts.openTicketsCount > 0
      ? `<div class="mt-6 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap">
          <div class="flex items-center gap-3">
            <i data-lucide="alert-circle" class="w-5 h-5 text-amber-400 shrink-0"></i>
            <div>
              <p class="font-bold text-xs text-amber-300">Alertas Operativas en Vivo</p>
              <p class="text-xs text-amber-200/80">
                ${data.alerts.outOfStockCount > 0 ? `${data.alerts.outOfStockCount} plato(s) marcados como agotados en el menú. ` : ""}
                ${data.alerts.openTicketsCount > 0 ? `${data.alerts.openTicketsCount} ticket(s) de escalamiento humano abiertos.` : ""}
              </p>
            </div>
          </div>
          <div class="flex gap-3 text-xs font-semibold">
            ${data.alerts.outOfStockCount > 0 ? `<a href="/admin/menu" class="text-amber-300 underline hover:text-amber-200">Ir a Menú</a>` : ""}
            ${data.alerts.openTicketsCount > 0 ? `<a href="/admin/conversations" class="text-amber-300 underline hover:text-amber-200">Ver Chats</a>` : ""}
          </div>
        </div>`
      : "";

  const topChannel = [...data.socialChannels].sort(
    (a, b) => b.revenue - a.revenue || b.conversations - a.conversations || b.orders - a.orders,
  )[0];
  const topChannelSummary =
    topChannel && (topChannel.conversations > 0 || topChannel.orders > 0)
      ? `${topChannel.label} lidera con ${topChannel.orders} pedido(s) y ${fmt(topChannel.revenue)} (${topChannel.percentRevenue}%).`
      : "Aún no hay pedidos ni conversaciones registradas en este período. Conecta canales o registra pedidos desde el agente.";

  const headerSubtitle =
    "Analítica unificada de todo el negocio: contabilidad, operación, clientes y rendimiento del agente IA en un solo lugar.";
  const qrSuffix = tablesLocked ? "" : ` · ${kpis.pedidosQrMesa} por QR`;

  const qrQuickChipsHtml = tablesLocked
    ? ""
    : `<button type="button" data-bi-prompt="¿Cuántos pedidos y ventas han entrado por QR en Mesas?" class="bi-prompt-chip px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-orange-500/20 hover:text-orange-300 border border-stone-800 text-[11px] text-stone-300 whitespace-nowrap shrink-0 transition cursor-pointer">📱 Pedidos QR en Mesas</button>
            <button type="button" data-bi-prompt="¿Cómo va la ocupación de mesas y las reservas del local?" class="bi-prompt-chip px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-orange-500/20 hover:text-orange-300 border border-stone-800 text-[11px] text-stone-300 whitespace-nowrap shrink-0 transition cursor-pointer">📅 Mesas y Reservas</button>`;

  const qrRecommendationHtml = tablesLocked
    ? ""
    : `<div class="p-3 rounded-xl bg-purple-500/10 border border-purple-500/25 flex items-start gap-2.5">
                  <i data-lucide="qr-code" class="w-4 h-4 text-purple-400 shrink-0 mt-0.5"></i>
                  <div>
                    <h4 class="text-xs font-bold text-purple-300">Carta QR en Mesas &amp; Venta Cruzada</h4>
                    <p class="text-[11px] text-stone-300 leading-snug mt-0.5">
                      Imprime los QR de tus ${kpis.mesasTotales} mesa(s) en Mesas → QR Mesa para recibir comandas directas en /cocina/local sin esperar al mesero.
                    </p>
                  </div>
                </div>`;

  const clientPayload = {
    period: data.period,
    kitchenFilter: data.kitchenFilter,
    activeTab,
    currency: data.currency,
    restaurantName: data.restaurantName,
    dailyTrend: data.dailyTrend,
    serviceChannels: visibleServiceChannels,
    byCategory: data.byCategory,
    ledgerOrders: data.ledgerOrders,
  };

  return `
    <div class="space-y-6 pb-8" id="bi-root">
      <!-- Top BI Header + Kitchen Scope + Period Filter + Export -->
      <div class="flex flex-col gap-4 bg-stone-900 p-5 rounded-2xl border border-stone-800">
        <div class="flex items-start sm:items-center gap-3.5 min-w-0">
          <div class="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/40 text-orange-400 flex items-center justify-center shrink-0">
            <i data-lucide="brain-circuit" class="w-6 h-6"></i>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2.5 flex-wrap">
              <h1 class="text-xl sm:text-2xl font-bold text-stone-100 tracking-tight">
                Análisis IA · Centro Contable &amp; Gerencial BI
              </h1>
            </div>
            <p class="text-stone-400 text-xs mt-1">${escapeHtml(headerSubtitle)}</p>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-800/80">
          <div class="flex flex-1 flex-wrap items-center gap-3 min-w-0">
            <div class="flex flex-1 min-w-[240px] gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800" aria-label="Filtro por modalidad">
              ${kitchenButtonsHtml}
            </div>
            <div class="flex flex-1 min-w-[260px] gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800" aria-label="Filtro por período">
              ${periodButtonsHtml}
            </div>
          </div>
          <button type="button" id="bi-export-csv" class="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 transition cursor-pointer shrink-0">
            <i data-lucide="file-spreadsheet" class="w-4 h-4"></i>
            Exportar Excel / CSV
          </button>
        </div>
      </div>

      <!-- 4 Navigation Tabs -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-2.5 border-b border-stone-800 pb-3">
        ${tabButtonsHtml}
      </div>

      <!-- ================================================================= -->
      <!-- TAB 1: RESUMEN EJECUTIVO                                          -->
      <!-- ================================================================= -->
      <section data-bi-panel="ejecutivo" class="${activeTab === "ejecutivo" ? "" : "hidden"} space-y-6">
        <!-- Row 1: Primary Financial & Operations KPIs -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          ${kpiCard({
            title: "Ingresos Netos (Período)",
            value: fmt(kpis.ingresosNetos),
            subtitle: `Hoy: ${fmt(kpis.ventasHoy)}`,
            icon: "dollar-sign",
            iconBg: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30",
          })}
          ${kpiCard({
            title: "Pedidos Procesados",
            value: String(kpis.pedidosProcesados),
            subtitle: `${kpis.activosOculta} domicilio · ${kpis.activosLocal} recoger activos`,
            icon: "shopping-bag",
            iconBg: "bg-blue-500/15 text-blue-400 border border-blue-500/30",
          })}
          ${kpiCard({
            title: "Ticket Promedio",
            value: fmt(kpis.ticketPromedio),
            subtitle: "Promedio por orden válida",
            icon: "trending-up",
            iconBg: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
          })}
          ${kpiCard({
            title: "Mesas & Reservas",
            value: `${kpis.mesasOcupadas}/${kpis.mesasTotales}`,
            subtitle: `${kpis.reservasPeriodo} res. · ${kpis.comensalesReservados} com.`,
            icon: "armchair",
            iconBg: "bg-purple-500/15 text-purple-400 border border-purple-500/30",
            locked: tablesLocked,
            badge: "Pro",
          })}
        </div>

        <!-- Row 2: Omnichannel AI Agent + QR Mesas KPIs -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          ${kpiCard({
            title: "Chats & Conversión IA",
            value: `${kpis.conversacionesPeriodo} (${kpis.tasaConversion}%)`,
            subtitle: "Chats → pedidos bot/reservas",
            icon: "messages-square",
            iconBg: "bg-cyan-500/15 text-cyan-400 border border-cyan-500/30",
          })}
          ${kpiCard({
            title: "Pedidos QR en Mesas",
            value: String(kpis.pedidosQrMesa),
            subtitle: `Ingresos QR: ${fmt(kpis.ventasQrMesa)}`,
            icon: "qr-code",
            iconBg: "bg-purple-500/15 text-purple-400 border border-purple-500/30",
            locked: tablesLocked,
            badge: "Pro",
          })}
          ${kpiCard({
            title: "Respuestas Bot & Costo",
            value: String(kpis.mensajesBotPeriodo),
            subtitle: `Costo LLM est.: $${kpis.costoIaUsd.toFixed(4)} USD`,
            icon: "bot",
            iconBg: "bg-orange-500/15 text-orange-400 border border-orange-500/30",
          })}
          ${kpiCard({
            title: "Clientes Únicos & Tickets",
            value: String(kpis.clientesUnicos),
            subtitle: `${kpis.ticketsAbiertos} tickets abiertos ahora`,
            icon: "users",
            iconBg: "bg-indigo-500/15 text-indigo-400 border border-indigo-500/30",
          })}
        </div>

        <!-- Charts Row: 7-Day Dual Kitchen Trend + Origin Channels Breakdown -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 bg-stone-900 border border-stone-800 rounded-2xl p-5">
            <div class="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div class="flex items-center gap-2">
                <i data-lucide="trending-up" class="w-4 h-4 text-emerald-400"></i>
                <h2 class="text-sm font-bold text-stone-100">Evolución de Ingresos: Domicilios vs Recoger (7 días)</h2>
              </div>
              <div class="flex items-center gap-3 text-[11px] text-stone-400">
                <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-orange-500"></span>Domicilios</span>
                <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>Recoger</span>
              </div>
            </div>
            <div class="h-[270px] w-full">
              <canvas id="bi-chart-revenue"></canvas>
            </div>
          </div>

          <div class="bg-stone-900 border border-stone-800 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div class="flex items-center gap-2 mb-1">
                <i data-lucide="share-2" class="w-4 h-4 text-orange-400"></i>
                <h2 class="text-sm font-bold text-stone-100">Arqueo por Canal de Origen</h2>
              </div>
              <p class="text-[11px] text-stone-400 mb-4">Ingresos captados por cada canal de origen (redes, web y otros).</p>
              <div class="space-y-3">
                ${socialRowsHtml}
              </div>
            </div>
            <div class="pt-4 mt-4 border-t border-stone-800 flex items-center justify-between">
              <span class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Total Período</span>
              <span class="text-base font-mono font-bold text-emerald-400">${escapeHtml(fmt(kpis.ingresosNetos))}</span>
            </div>
          </div>
        </div>

        <!-- Bottom Row: Service/Station Doughnut + Recent Orders + Top Customers -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="bg-stone-900 border border-stone-800 rounded-2xl p-5">
            <div class="flex items-center gap-2 mb-3">
              <i data-lucide="truck" class="w-4 h-4 text-orange-400"></i>
              <h2 class="text-sm font-bold text-stone-100">Ventas por Modalidad</h2>
            </div>
            <div class="h-44 w-full mb-4">
              <canvas id="bi-chart-service"></canvas>
            </div>
            <div class="space-y-2">
              ${serviceLegendHtml}
              ${tablesLocked ? '<p class="text-[10px] text-stone-500 pt-1">En Mesa y pedidos por QR: Plan PRO.</p>' : ""}
            </div>
          </div>

          <div class="bg-stone-900 border border-stone-800 rounded-2xl overflow-hidden flex flex-col">
            <div class="px-4 py-3 border-b border-stone-800 flex items-center justify-between bg-stone-950/40">
              <h2 class="text-xs font-bold uppercase tracking-wider text-stone-200 flex items-center gap-2">
                <i data-lucide="chef-hat" class="w-4 h-4 text-emerald-400"></i>
                Últimos Pedidos
              </h2>
              <a href="/admin/orders" class="text-[11px] font-semibold text-orange-400 hover:underline">Ver todos →</a>
            </div>
            <div class="flex-1">${recentOrdersHtml}</div>
          </div>

          <div class="bg-stone-900 border border-stone-800 rounded-2xl overflow-hidden flex flex-col">
            <div class="px-4 py-3 border-b border-stone-800 flex items-center justify-between bg-stone-950/40">
              <h2 class="text-xs font-bold uppercase tracking-wider text-stone-200 flex items-center gap-2">
                <i data-lucide="award" class="w-4 h-4 text-amber-400"></i>
                Top Clientes Frecuentes
              </h2>
              <a href="/admin/conversations" class="text-[11px] font-semibold text-orange-400 hover:underline">Ver chats →</a>
            </div>
            <div class="flex-1 flex flex-col">${topCustomersHtml}</div>
          </div>
        </div>
      </section>

      <!-- ================================================================= -->
      <!-- TAB 2: CONTABILIDAD Y CAJA                                        -->
      <!-- ================================================================= -->
      <section data-bi-panel="contable" class="${activeTab === "contable" ? "" : "hidden"} space-y-6">
        <!-- P&L Summary Cards -->
        <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div class="bg-stone-900 border border-stone-800 rounded-2xl p-5">
            <p class="text-[10px] font-bold uppercase tracking-wider text-orange-400">(+) Domicilios</p>
            <p class="text-2xl font-mono font-bold text-stone-100 mt-1">${escapeHtml(fmt(kpis.ventasOculta))}</p>
            <p class="text-[11px] text-stone-500 mt-1">${kpis.pedidosOculta} pedido(s) a domicilio</p>
          </div>
          <div class="bg-stone-900 border border-stone-800 rounded-2xl p-5">
            <p class="text-[10px] font-bold uppercase tracking-wider text-cyan-400">${tablesLocked ? "(+) Recoger" : "(+) Mesas &amp; Recoger"}</p>
            <p class="text-2xl font-mono font-bold text-cyan-300 mt-1">${escapeHtml(fmt(kpis.ventasLocal))}</p>
            <p class="text-[11px] text-stone-500 mt-1">${tablesLocked ? `Recoger: ${escapeHtml(fmt(kpis.ventasRecoger))}` : `Mesa: ${escapeHtml(fmt(kpis.ventasMesa))} · Recoger: ${escapeHtml(fmt(kpis.ventasRecoger))} · QR: ${kpis.pedidosQrMesa}`}</p>
          </div>
          <div class="bg-stone-900 border border-stone-800 rounded-2xl p-5">
            <p class="text-[10px] font-bold uppercase tracking-wider text-rose-400">(-) Cancelados &amp; Costo IA</p>
            <p class="text-2xl font-mono font-bold text-rose-400 mt-1">-${escapeHtml(fmt(kpis.canceladosTotal))}</p>
            <p class="text-[11px] text-stone-500 mt-1">${kpis.canceladosCount} cancelado(s) · LLM $${kpis.costoIaUsd.toFixed(4)} USD</p>
          </div>
          <div class="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-5">
            <p class="text-[10px] font-bold uppercase tracking-wider text-emerald-300">(=) Ingreso Neto Consolidado</p>
            <p class="text-2xl font-mono font-bold text-emerald-400 mt-1">${escapeHtml(fmt(kpis.ingresosNetos))}</p>
            <p class="text-[11px] text-emerald-300/80 mt-1">${kpis.pedidosProcesados} transacciones válidas</p>
          </div>
        </div>

        <!-- Accounting Ledger Table -->
        <div class="bg-stone-900 border border-stone-800 rounded-2xl overflow-hidden">
          <div class="p-5 border-b border-stone-800 bg-stone-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 class="text-sm font-bold text-stone-100 flex items-center gap-2">
                <i data-lucide="filter" class="w-4 h-4 text-emerald-400"></i>
                Libro Diario de Movimientos Contables (<span id="bi-ledger-count">${data.ledgerOrders.length}</span>)
              </h2>
              <p class="text-xs text-stone-400 mt-0.5">Filtra por modalidad, origen del pedido, tipo de servicio o estado y exporta a Excel/CSV.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="bi-filter-kitchen" class="h-9 px-3 rounded-xl border border-stone-700 bg-stone-950 text-xs text-stone-200">
                <option value="all">Todas</option>
                <option value="cocina_oculta">Domicilios</option>
                <option value="cocina_local">Recoger</option>
              </select>
              <select id="bi-filter-social" class="h-9 px-3 rounded-xl border border-stone-700 bg-stone-950 text-xs text-stone-200">
                <option value="all">Todos los orígenes</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="instagram">Instagram</option>
                <option value="messenger">Messenger</option>
                <option value="telegram">Telegram</option>
                <option value="web">Widget Web</option>
                ${tablesLocked ? "" : '<option value="qr_mesa">QR en Mesa</option>'}
                <option value="directo">Directo</option>
              </select>
              <select id="bi-filter-service" class="h-9 px-3 rounded-xl border border-stone-700 bg-stone-950 text-xs text-stone-200">
                <option value="all">Todas las modalidades</option>
                <option value="domicilio">Domicilio</option>
                ${tablesLocked ? "" : '<option value="mesa">En Mesa</option>'}
                <option value="recoger">Para Recoger</option>
              </select>
              <select id="bi-filter-status" class="h-9 px-3 rounded-xl border border-stone-700 bg-stone-950 text-xs text-stone-200">
                <option value="all">Todos los estados</option>
                <option value="nuevo">Nuevo</option>
                <option value="preparando">Preparando</option>
                <option value="listo">Listo</option>
                <option value="entregado">Entregado</option>
                <option value="cancelado">Cancelado</option>
              </select>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="bg-stone-950/60 border-b border-stone-800 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  <th class="py-3 px-4">Fecha / Hora</th>
                  <th class="py-3 px-4">Orden #</th>
                  <th class="py-3 px-4">Cliente</th>
                  <th class="py-3 px-4">Canal de venta</th>
                  <th class="py-3 px-4">Origen</th>
                  <th class="py-3 px-4">Tipo de servicio</th>
                  <th class="py-3 px-4">Detalle Platos</th>
                  <th class="py-3 px-4 text-right">Total Neto</th>
                  <th class="py-3 px-4 text-center">Estado</th>
                </tr>
              </thead>
              <tbody id="bi-ledger-body" class="divide-y divide-stone-800/70"></tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- ================================================================= -->
      <!-- TAB 3: RENTABILIDAD DE MENÚ                                       -->
      <!-- ================================================================= -->
      <section data-bi-panel="rentabilidad" class="${activeTab === "rentabilidad" ? "" : "hidden"} grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="bg-stone-900 border border-stone-800 rounded-2xl p-5">
          <div class="flex items-center gap-2 mb-1">
            <i data-lucide="utensils-crossed" class="w-4 h-4 text-orange-400"></i>
            <h2 class="text-sm font-bold text-stone-100">Ranking de Platos por Ingresos Reales</h2>
          </div>
          <p class="text-xs text-stone-400 mb-4">Calculado automáticamente a partir de los ítems vendidos en el período y filtro activos.</p>
          ${topDishesHtml}
          ${outOfStockCardHtml}
        </div>

        <div class="bg-stone-900 border border-stone-800 rounded-2xl p-5 flex flex-col">
          <div class="flex items-center gap-2 mb-1">
            <i data-lucide="bar-chart-3" class="w-4 h-4 text-blue-400"></i>
            <h2 class="text-sm font-bold text-stone-100">Ingresos por Categoría del Menú</h2>
          </div>
          <p class="text-xs text-stone-400 mb-4">Participación de ventas por categoría en el filtro seleccionado.</p>
          ${
            data.byCategory.length === 0
              ? `<div class="py-12 text-center text-stone-500 text-xs flex-1 flex items-center justify-center">
                  Aún no hay ventas por categoría registradas en este período.
                </div>`
              : `<div class="h-[300px] w-full">
                  <canvas id="bi-chart-categories"></canvas>
                </div>`
          }
        </div>
      </section>

      <!-- ================================================================= -->
      <!-- TAB 4: CONSULTOR & ASESOR IA                                      -->
      <!-- ================================================================= -->
      <section data-bi-panel="consultor" class="${activeTab === "consultor" ? "" : "hidden"} grid grid-cols-1 lg:grid-cols-12 gap-6">
        <!-- Left: Interactive AI Consultant Chat -->
        <div class="lg:col-span-7 xl:col-span-8 flex flex-col h-[600px] bg-stone-900 rounded-2xl border border-stone-800 overflow-hidden">
          <div class="px-5 py-3.5 h-[68px] shrink-0 border-b border-orange-500/20 flex items-center justify-between bg-gradient-to-r from-orange-600/90 via-amber-600/85 to-orange-700/90 text-white">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <i data-lucide="sparkles" class="w-4 h-4"></i>
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-nowrap">
                  <h3 class="font-bold text-sm truncate">Consultor IA &amp; Auditor de Negocio</h3>
                </div>
                <p class="text-[11px] text-orange-100 truncate">Análisis contable, operativo y estratégico.</p>
              </div>
            </div>
            <button type="button" id="bi-chat-reset" title="Reiniciar chat" class="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition cursor-pointer shrink-0">
              <i data-lucide="rotate-ccw" class="w-4 h-4"></i>
            </button>
          </div>

          <div id="bi-chat-messages" class="flex-1 p-4 overflow-y-auto space-y-3.5 bg-stone-950/60"></div>

          <!-- Quick Suggestions -->
          <div class="px-3.5 py-2 border-t border-stone-800 bg-stone-900/90 flex gap-2 overflow-x-auto">
            <button type="button" data-bi-prompt="¿Cómo va el comparativo entre Domicilios y Recoger?" class="bi-prompt-chip px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-orange-500/20 hover:text-orange-300 border border-stone-800 text-[11px] text-stone-300 whitespace-nowrap shrink-0 transition cursor-pointer">📊 Domicilios vs Recoger</button>
            ${qrQuickChipsHtml}
            <button type="button" data-bi-prompt="¿Cómo rinden WhatsApp, Instagram, Messenger, Telegram y Web?" class="bi-prompt-chip px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-orange-500/20 hover:text-orange-300 border border-stone-800 text-[11px] text-stone-300 whitespace-nowrap shrink-0 transition cursor-pointer">💬 WhatsApp vs Instagram</button>
            <button type="button" data-bi-prompt="¿Cuáles son los platos más vendidos y más rentables del menú?" class="bi-prompt-chip px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-orange-500/20 hover:text-orange-300 border border-stone-800 text-[11px] text-stone-300 whitespace-nowrap shrink-0 transition cursor-pointer">🍽️ Platos más Rentables</button>
            <button type="button" data-bi-prompt="¿Qué recomendaciones me das para subir la conversión y el ticket promedio?" class="bi-prompt-chip px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-orange-500/20 hover:text-orange-300 border border-stone-800 text-[11px] text-stone-300 whitespace-nowrap shrink-0 transition cursor-pointer">📈 Subir Ticket y Conversión</button>
          </div>

          <form id="bi-chat-form" class="p-3 border-t border-stone-800 bg-stone-900 flex items-center gap-2">
            <input id="bi-chat-input" type="text" placeholder="Pregúntale al Consultor sobre Domicilios, Recoger, pedidos o finanzas..." class="h-10 px-3.5 rounded-xl border border-stone-700 bg-stone-950 text-xs text-stone-100 flex-1 focus:outline-none focus:border-orange-500" />
            <button type="button" id="bi-voice-btn" title="Dictar por voz" class="h-10 w-10 rounded-xl border border-stone-700 bg-stone-950 hover:border-stone-500 text-stone-400 hover:text-stone-100 flex items-center justify-center shrink-0 transition cursor-pointer">
              <i data-lucide="mic" class="w-4 h-4"></i>
            </button>
            <button type="submit" id="bi-chat-send" class="h-10 px-4 rounded-xl bg-orange-500 hover:bg-orange-400 text-stone-950 font-bold text-xs inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer">
              <i data-lucide="send" class="w-3.5 h-3.5"></i>
              <span class="hidden sm:inline">Preguntar</span>
            </button>
          </form>
        </div>

        <!-- Right: Agente Insights -->
        <div class="lg:col-span-5 xl:col-span-4 flex flex-col h-[600px] bg-stone-900 rounded-2xl border border-stone-800 overflow-hidden">
          <div class="h-[68px] px-5 py-3.5 shrink-0 border-b border-emerald-500/20 flex items-center justify-between gap-3 bg-gradient-to-r from-emerald-700/90 to-teal-800/90 text-white">
            <div class="min-w-0 flex-1">
              <h3 class="text-sm font-bold flex items-center gap-2 whitespace-nowrap truncate">
                <i data-lucide="sparkles" class="w-4 h-4 shrink-0"></i>
                <span class="truncate">Agente Insights · ${escapeHtml(data.restaurantName)}</span>
              </h3>
              <p class="text-[11px] text-emerald-100 truncate">Diagnóstico contable, operativo y omnicanal automático.</p>
            </div>
            <span title="En vivo" class="relative flex items-center justify-center w-6 h-6 rounded-full bg-[#39ff14]/20 border border-[#39ff14]/50 shadow-[0_0_12px_rgba(57,255,20,0.45)] shrink-0">
              <span class="animate-ping absolute inline-flex h-3 w-3 rounded-full bg-[#39ff14] opacity-75"></span>
              <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#22c55e]"></span>
            </span>
          </div>

          <div class="p-3.5 flex flex-col flex-1 overflow-y-auto space-y-2.5">
            <div class="grid grid-cols-2 gap-2.5 shrink-0">
              <div class="p-3 bg-stone-950/70 rounded-xl border border-stone-800">
                <span class="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">Conversión IA</span>
                <span class="text-lg font-mono font-bold text-emerald-400">${kpis.tasaConversion}%</span>
                <span class="text-[10px] text-stone-500 block mt-0.5">Chats → Ventas</span>
              </div>
              <div class="p-3 bg-stone-950/70 rounded-xl border border-stone-800">
                <span class="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">Ticket Promedio</span>
                <span class="text-lg font-mono font-bold text-stone-100">${escapeHtml(fmt(kpis.ticketPromedio))}</span>
                <span class="text-[10px] text-stone-500 block mt-0.5">Por orden procesada</span>
              </div>
            </div>

            <div class="space-y-2.5 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Recomendaciones Prioritarias</span>
                <span class="text-[10px] font-mono text-emerald-400/80">IA</span>
              </div>

              ${
                data.alerts.outOfStockCount > 0 || data.alerts.openTicketsCount > 0
                  ? `<div class="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2.5">
                      <i data-lucide="alert-circle" class="w-4 h-4 text-rose-400 shrink-0 mt-0.5"></i>
                      <div>
                        <h4 class="text-xs font-bold text-rose-300">Alertas Activas (${data.alerts.outOfStockCount + data.alerts.openTicketsCount})</h4>
                        <p class="text-[11px] text-stone-300 leading-snug mt-0.5">
                          ${data.alerts.outOfStockCount > 0 ? `${data.alerts.outOfStockCount} plato(s) agotado(s). ` : ""}${data.alerts.openTicketsCount > 0 ? `${data.alerts.openTicketsCount} ticket(s) humano(s) pendiente(s).` : ""}
                        </p>
                      </div>
                    </div>`
                  : ""
              }

              <div id="bi-dynamic-recs" class="space-y-2.5">
                <div class="p-3 rounded-xl bg-blue-500/10 border border-blue-500/25 flex items-start gap-2.5">
                  <i data-lucide="share-2" class="w-4 h-4 text-blue-400 shrink-0 mt-0.5"></i>
                  <div>
                    <h4 class="text-xs font-bold text-blue-300">Desempeño por Canal de Origen</h4>
                    <p class="text-[11px] text-stone-300 leading-snug mt-0.5">${escapeHtml(topChannelSummary)}</p>
                  </div>
                </div>

                <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5">
                  <i data-lucide="wallet" class="w-4 h-4 text-amber-400 shrink-0 mt-0.5"></i>
                  <div>
                    <h4 class="text-xs font-bold text-amber-300">Balance Domicilios &amp; Recoger</h4>
                    <p class="text-[11px] text-stone-300 leading-snug mt-0.5">
                      Domicilios suma ${escapeHtml(fmt(kpis.ventasOculta))} (${kpis.pedidosOculta} ped.) y Recoger suma ${escapeHtml(fmt(kpis.ventasLocal))} (${kpis.pedidosLocal} ped.${qrSuffix}).
                    </p>
                  </div>
                </div>

                ${qrRecommendationHtml}

                <div class="p-3 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-start gap-2.5">
                  <i data-lucide="utensils-crossed" class="w-4 h-4 text-teal-400 shrink-0 mt-0.5"></i>
                  <div>
                    <h4 class="text-xs font-bold text-teal-300">Plato Estrella</h4>
                    <p class="text-[11px] text-stone-300 leading-snug mt-0.5">
                      ${
                        data.topDishes[0]
                          ? `${escapeHtml(data.topDishes[0].name)} lidera con ${data.topDishes[0].units} und. y ${escapeHtml(fmt(data.topDishes[0].revenue))}. Destácalo en el menú.`
                          : "Aún no hay ventas suficientes para calcular el plato estrella."
                      }
                    </p>
                  </div>
                </div>

                <div class="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-start gap-2.5">
                  <i data-lucide="users" class="w-4 h-4 text-indigo-400 shrink-0 mt-0.5"></i>
                  <div>
                    <h4 class="text-xs font-bold text-indigo-300">Clientes Frecuentes</h4>
                    <p class="text-[11px] text-stone-300 leading-snug mt-0.5">
                      ${kpis.clientesUnicos} cliente(s) único(s). Invítalos a repetir con un cupón.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <button type="button" id="bi-reanalyze-btn" class="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 mt-auto transition cursor-pointer">
              <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
              Re-analizar Negocio con IA
            </button>
          </div>
        </div>
      </section>

      ${alertsBannerHtml}
    </div>

    <script>
      (function () {
        const DATA = ${safeJsonForScript(clientPayload)};
        let currentTab = DATA.activeTab || "ejecutivo";
        let chartsInitialized = { revenue: false, service: false, categories: false };

        function fmtMoney(v) {
          const n = Math.round(Number(v || 0));
          return DATA.currency === "COP" ? "$" + n.toLocaleString("es-CO") : DATA.currency + " " + n.toLocaleString("es-CO");
        }

        function esc(s) {
          return String(s ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
        }

        // ── Tabs ────────────────────────────────────────────────────────────
        function switchTab(tabId) {
          currentTab = tabId;
          document.querySelectorAll("[data-bi-panel]").forEach((el) => {
            el.classList.toggle("hidden", el.getAttribute("data-bi-panel") !== tabId);
          });
          document.querySelectorAll(".bi-tab-btn").forEach((btn) => {
            const active = btn.getAttribute("data-bi-tab") === tabId;
            btn.className = "bi-tab-btn w-full py-2.5 px-3 rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider border transition flex items-center justify-center gap-2 " +
              (active
                ? "bg-orange-500/15 text-orange-400 border-orange-500/60 shadow-sm"
                : "bg-stone-900 text-stone-400 border-stone-800 hover:border-stone-700 hover:text-stone-200");
          });
          document.querySelectorAll("[data-period-link]").forEach((a) => {
            const p = a.getAttribute("data-period-link");
            a.setAttribute("href", "/admin/ai-analytics?period=" + p + "&kitchen=" + DATA.kitchenFilter + "&tab=" + tabId);
          });
          document.querySelectorAll("[data-kitchen-link]").forEach((a) => {
            const k = a.getAttribute("data-kitchen-link");
            a.setAttribute("href", "/admin/ai-analytics?period=" + DATA.period + "&kitchen=" + k + "&tab=" + tabId);
          });
          const url = new URL(window.location.href);
          url.searchParams.set("tab", tabId);
          window.history.replaceState({}, "", url.toString());
          initChartsForTab(tabId);
        }

        document.querySelectorAll(".bi-tab-btn").forEach((btn) => {
          btn.addEventListener("click", () => switchTab(btn.getAttribute("data-bi-tab")));
        });

        // ── Chart.js Visualizations ─────────────────────────────────────────
        function initChartsForTab(tabId) {
          if (!window.Chart) return;
          if (tabId === "ejecutivo") {
            if (!chartsInitialized.revenue) {
              const ctx = document.getElementById("bi-chart-revenue");
              if (ctx) {
                chartsInitialized.revenue = true;
                new Chart(ctx, {
                  type: "line",
                  data: {
                    labels: DATA.dailyTrend.map((d) => d.label),
                    datasets: [
                      {
                        label: "Domicilios",
                        data: DATA.dailyTrend.map((d) => d.revenueOculta),
                        borderColor: "#f97316",
                        backgroundColor: "rgba(249, 115, 22, 0.14)",
                        borderWidth: 2.5,
                        fill: true,
                        tension: 0.35,
                        pointRadius: 3,
                        pointBackgroundColor: "#f97316",
                      },
                      {
                        label: "Recoger",
                        data: DATA.dailyTrend.map((d) => d.revenueLocal),
                        borderColor: "#22c55e",
                        backgroundColor: "rgba(34, 197, 94, 0.14)",
                        borderWidth: 2.5,
                        fill: true,
                        tension: 0.35,
                        pointRadius: 3,
                        pointBackgroundColor: "#22c55e",
                      },
                    ],
                  },
                  options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        callbacks: {
                          label: (c) => c.dataset.label + ": " + fmtMoney(c.parsed.y),
                        },
                      },
                    },
                    scales: {
                      x: { ticks: { color: "#57534e", font: { size: 11 } }, grid: { color: "rgba(120,113,108,0.18)" } },
                      y: {
                        beginAtZero: true,
                        ticks: {
                          color: "#57534e",
                          font: { size: 11 },
                          callback: (v) => (v >= 1000 ? "$" + Math.round(v / 1000) + "k" : "$" + v),
                        },
                        grid: { color: "rgba(120,113,108,0.18)" },
                      },
                    },
                  },
                });
              }
            }
            if (!chartsInitialized.service) {
              const ctx2 = document.getElementById("bi-chart-service");
              if (ctx2) {
                chartsInitialized.service = true;
                const hasData = DATA.serviceChannels.some((s) => s.amount > 0);
                new Chart(ctx2, {
                  type: "doughnut",
                  data: {
                    labels: hasData ? DATA.serviceChannels.map((s) => s.name) : ["Sin ventas"],
                    datasets: [
                      {
                        data: hasData ? DATA.serviceChannels.map((s) => s.amount) : [1],
                        backgroundColor: hasData ? DATA.serviceChannels.map((s) => s.color) : ["#292524"],
                        borderWidth: 0,
                      },
                    ],
                  },
                  options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: "66%",
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        callbacks: {
                          label: (c) => (hasData ? c.label + ": " + fmtMoney(c.parsed) : "Sin ventas registradas"),
                        },
                      },
                    },
                  },
                });
              }
            }
          }

          if (tabId === "rentabilidad" && !chartsInitialized.categories && DATA.byCategory.length > 0) {
            const ctx3 = document.getElementById("bi-chart-categories");
            if (ctx3) {
              chartsInitialized.categories = true;
              new Chart(ctx3, {
                type: "bar",
                data: {
                  labels: DATA.byCategory.map((c) => c.category),
                  datasets: [
                    {
                      label: "Ingresos",
                      data: DATA.byCategory.map((c) => c.revenue),
                      backgroundColor: "#f97316",
                      borderRadius: 6,
                    },
                  ],
                },
                options: {
                  indexAxis: "y",
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: (c) => "Ingresos: " + fmtMoney(c.parsed.x) } },
                  },
                  scales: {
                    x: {
                      beginAtZero: true,
                      ticks: {
                        color: "#57534e",
                        font: { size: 11 },
                        callback: (v) => (v >= 1000 ? "$" + Math.round(v / 1000) + "k" : "$" + v),
                      },
                      grid: { color: "rgba(120,113,108,0.18)" },
                    },
                    y: { ticks: { color: "#1c1917", font: { size: 12, weight: 600 } }, grid: { display: false } },
                  },
                },
              });
            }
          }
        }

        // ── Accounting Ledger Filtering & CSV Export ────────────────────────
        const kitchenSel = document.getElementById("bi-filter-kitchen");
        const socialSel = document.getElementById("bi-filter-social");
        const serviceSel = document.getElementById("bi-filter-service");
        const statusSel = document.getElementById("bi-filter-status");
        const ledgerBody = document.getElementById("bi-ledger-body");
        const ledgerCount = document.getElementById("bi-ledger-count");

        const ORIGIN_LABELS = {
          whatsapp: "WhatsApp",
          instagram: "Instagram",
          messenger: "Messenger",
          telegram: "Telegram",
          web: "Widget Web",
          qr_mesa: "QR en Mesa",
          directo: "Directo",
        };
        const SERVICE_LABELS = { domicilio: "Domicilio", mesa: "En Mesa", recoger: "Para Recoger" };

        function getFilteredLedger() {
          const kf = kitchenSel ? kitchenSel.value : "all";
          const sf = socialSel ? socialSel.value : "all";
          const dv = serviceSel ? serviceSel.value : "all";
          const st = statusSel ? statusSel.value : "all";
          return DATA.ledgerOrders.filter((o) => {
            if (kf !== "all" && o.kitchenStation !== kf) return false;
            if (sf !== "all" && o.socialChannel !== sf) return false;
            if (dv !== "all" && o.deliveryType !== dv) return false;
            if (st !== "all" && o.status !== st) return false;
            return true;
          });
        }

        function renderLedger() {
          const rows = getFilteredLedger();
          if (ledgerCount) ledgerCount.textContent = String(rows.length);
          if (!ledgerBody) return;
          if (rows.length === 0) {
            ledgerBody.innerHTML = '<tr><td colspan="9" class="py-12 text-center text-stone-500">No hay movimientos contables que coincidan con los filtros seleccionados.</td></tr>';
            return;
          }
          ledgerBody.innerHTML = rows
            .map((o) => {
              const d = new Date(o.createdAt);
              const dateStr = d.toLocaleDateString("es-CO");
              const timeStr = d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
              const sedeText = o.kitchenStation === "cocina_local"
                ? (o.tableName ? o.tableName : "Recoger")
                : "Domicilio";
              const sedeCls = o.kitchenStation === "cocina_local"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-orange-500/15 text-orange-300 border-orange-500/30";
              return '<tr class="hover:bg-stone-800/40">' +
                '<td class="py-3 px-4 whitespace-nowrap text-stone-300">' + esc(dateStr) + ' <span class="text-stone-500">' + esc(timeStr) + '</span></td>' +
                '<td class="py-3 px-4 font-mono font-bold text-stone-100">#' + esc(o.shortId) + '</td>' +
                '<td class="py-3 px-4 font-medium text-stone-200">' + esc(o.customerName) + '</td>' +
                '<td class="py-3 px-4"><span class="px-2 py-0.5 rounded-md border text-[10px] font-semibold ' + sedeCls + '">' + esc(sedeText) + '</span></td>' +
                '<td class="py-3 px-4"><span class="px-2 py-0.5 rounded-md bg-stone-800 text-stone-200 text-[10px] font-semibold">' + esc(ORIGIN_LABELS[o.socialChannel] || o.socialChannel) + '</span></td>' +
                '<td class="py-3 px-4 text-stone-300">' + esc(SERVICE_LABELS[o.deliveryType] || o.deliveryType) + '</td>' +
                '<td class="py-3 px-4 text-stone-400 max-w-xs truncate" title="' + esc(o.itemsSummary) + '">' + esc(o.itemsSummary || "-") + '</td>' +
                '<td class="py-3 px-4 text-right font-mono font-bold text-emerald-400">' + esc(fmtMoney(o.total)) + '</td>' +
                '<td class="py-3 px-4 text-center"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold border border-stone-700 bg-stone-800 text-stone-200">' + esc(o.status) + '</span></td>' +
                '</tr>';
            })
            .join("");
        }

        [kitchenSel, socialSel, serviceSel, statusSel].forEach((el) => {
          if (el) el.addEventListener("change", renderLedger);
        });
        renderLedger();

        const exportBtn = document.getElementById("bi-export-csv");
        if (exportBtn) {
          exportBtn.addEventListener("click", () => {
            const rows = getFilteredLedger();
            if (rows.length === 0) {
              alert("No hay movimientos en el período seleccionado para exportar.");
              return;
            }
            const headers = ["Fecha", "Hora", "Orden #", "Cliente", "Teléfono", "Canal de venta", "Mesa", "Origen", "Tipo de servicio", "Estado", "Detalle Platos", "Total Neto (" + DATA.currency + ")"];
            const csvRows = rows.map((o) => {
              const d = new Date(o.createdAt);
              return [
                d.toLocaleDateString("es-CO"),
                d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }),
                o.shortId,
                '"' + String(o.customerName).replace(/"/g, '""') + '"',
                o.customerPhone,
                o.kitchenStation === "cocina_local" ? "Recoger" : "Domicilio",
                '"' + String(o.tableName || "").replace(/"/g, '""') + '"',
                ORIGIN_LABELS[o.socialChannel] || o.socialChannel,
                SERVICE_LABELS[o.deliveryType] || o.deliveryType,
                o.status,
                '"' + String(o.itemsSummary).replace(/"/g, '""') + '"',
                o.total,
              ].join(",");
            });
            const csv = "\\uFEFF" + [headers.join(","), ...csvRows].join("\\n");
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "Analisis_IA_Libro_Contable_" + new Date().toISOString().slice(0, 10) + ".csv";
            a.click();
            URL.revokeObjectURL(url);
          });
        }

        // ── AI Consultant Chat + Voice ──────────────────────────────────────
        const chatContainer = document.getElementById("bi-chat-messages");
        const chatForm = document.getElementById("bi-chat-form");
        const chatInput = document.getElementById("bi-chat-input");
        const chatReset = document.getElementById("bi-chat-reset");
        const voiceBtn = document.getElementById("bi-voice-btn");
        const reanalyzeBtn = document.getElementById("bi-reanalyze-btn");

        const welcomeText = "¡Hola! Soy tu Consultor IA y Auditor de Negocio para " + DATA.restaurantName + ".\\n\\nTengo acceso en tiempo real a los pedidos a domicilio y para recoger, ventas por redes sociales, platos más rentables y costos operativos.\\n\\n¿En qué decisión contable, operativa o comercial te puedo ayudar hoy?";
        let chatHistory = [{ id: "welcome", role: "assistant", content: welcomeText, time: new Date() }];
        let isSending = false;
        let speakingId = null;

        function formatReplyHtml(text) {
          return esc(text).replace(/\\*\\*(.+?)\\*\\*/g, "<strong>$1</strong>").replace(/\\n/g, "<br>");
        }

        function renderChat() {
          if (!chatContainer) return;
          chatContainer.innerHTML = chatHistory
            .map((m) => {
              const isUser = m.role === "user";
              const timeStr = m.time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
              return '<div class="flex gap-2.5 ' + (isUser ? "justify-end" : "justify-start") + '">' +
                (!isUser
                  ? '<div class="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5"><i data-lucide="bot" class="w-3.5 h-3.5"></i></div>'
                  : "") +
                '<div class="max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ' +
                  (isUser
                    ? "bg-orange-500 text-stone-950 font-medium rounded-br-sm"
                    : "bg-stone-900 text-stone-200 border border-stone-800 rounded-bl-sm") +
                '">' +
                  '<div>' + formatReplyHtml(m.content) + '</div>' +
                  '<div class="flex items-center justify-between gap-3 mt-2 pt-1 border-t ' + (isUser ? "border-black/15" : "border-stone-800") + '">' +
                    '<span class="text-[10px] ' + (isUser ? "text-stone-900/70" : "text-stone-500") + '">' + esc(timeStr) + '</span>' +
                    (!isUser
                      ? '<div class="flex items-center gap-1.5">' +
                          '<button type="button" data-speak-id="' + esc(m.id) + '" class="text-stone-400 hover:text-stone-100 cursor-pointer" title="Escuchar"><i data-lucide="' + (speakingId === m.id ? "square" : "volume-2") + '" class="w-3 h-3"></i></button>' +
                          '<button type="button" data-copy-id="' + esc(m.id) + '" class="text-stone-400 hover:text-stone-100 cursor-pointer" title="Copiar"><i data-lucide="copy" class="w-3 h-3"></i></button>' +
                        '</div>'
                      : "") +
                  '</div>' +
                '</div>' +
              '</div>';
            })
            .join("") +
            (isSending
              ? '<div class="flex gap-2.5 justify-start items-center"><div class="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0"><i data-lucide="bot" class="w-3.5 h-3.5"></i></div><div class="bg-stone-900 border border-stone-800 rounded-2xl px-3.5 py-2 text-xs text-stone-400 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>Analizando datos de ambas cocinas y canales...</div></div>'
              : "");

          chatContainer.scrollTop = chatContainer.scrollHeight;
          if (window.lucide) lucide.createIcons();

          chatContainer.querySelectorAll("[data-speak-id]").forEach((btn) => {
            btn.addEventListener("click", () => {
              const id = btn.getAttribute("data-speak-id");
              const msg = chatHistory.find((x) => String(x.id) === String(id));
              if (!msg || !("speechSynthesis" in window)) return;
              if (speakingId === id) {
                window.speechSynthesis.cancel();
                speakingId = null;
                renderChat();
                return;
              }
              window.speechSynthesis.cancel();
              speakingId = id;
              renderChat();
              const u = new SpeechSynthesisUtterance(msg.content.replace(/[*#_]/g, ""));
              u.lang = "es-CO";
              u.onend = () => { speakingId = null; renderChat(); };
              u.onerror = () => { speakingId = null; renderChat(); };
              window.speechSynthesis.speak(u);
            });
          });

          chatContainer.querySelectorAll("[data-copy-id]").forEach((btn) => {
            btn.addEventListener("click", () => {
              const id = btn.getAttribute("data-copy-id");
              const msg = chatHistory.find((x) => String(x.id) === String(id));
              if (msg && navigator.clipboard) navigator.clipboard.writeText(msg.content);
            });
          });
        }

        async function sendChatMessage(rawText) {
          const text = String(rawText || (chatInput ? chatInput.value : "")).trim();
          if (!text || isSending) return;
          chatHistory.push({ id: String(Date.now()), role: "user", content: text, time: new Date() });
          if (chatInput) chatInput.value = "";
          isSending = true;
          renderChat();

          try {
            const res = await fetch("/admin/ai-analytics/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                message: text,
                period: DATA.period,
                kitchen: DATA.kitchenFilter,
                history: chatHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
              }),
            });
            const json = await res.json();
            chatHistory.push({
              id: String(Date.now() + 1),
              role: "assistant",
              content: json.reply || "No se pudo obtener respuesta del consultor.",
              time: new Date(),
            });
          } catch {
            chatHistory.push({
              id: String(Date.now() + 1),
              role: "assistant",
              content: "Error de conexión al consultar el motor de Análisis IA. Intenta de nuevo.",
              time: new Date(),
            });
          } finally {
            isSending = false;
            renderChat();
          }
        }

        if (chatForm) {
          chatForm.addEventListener("submit", (e) => {
            e.preventDefault();
            sendChatMessage();
          });
        }
        document.querySelectorAll(".bi-prompt-chip").forEach((btn) => {
          btn.addEventListener("click", () => sendChatMessage(btn.getAttribute("data-bi-prompt")));
        });
        if (chatReset) {
          chatReset.addEventListener("click", () => {
            chatHistory = [{ id: "welcome", role: "assistant", content: welcomeText, time: new Date() }];
            renderChat();
          });
        }
        const dynamicRecsEl = document.getElementById("bi-dynamic-recs");
        const TONE_STYLES = {
          blue: {
            box: "bg-blue-500/10 border-blue-500/25",
            icon: "share-2",
            iconCls: "text-blue-400",
            titleCls: "text-blue-300",
          },
          amber: {
            box: "bg-amber-500/10 border-amber-500/25",
            icon: "wallet",
            iconCls: "text-amber-400",
            titleCls: "text-amber-300",
          },
          purple: {
            box: "bg-purple-500/10 border-purple-500/25",
            icon: "qr-code",
            iconCls: "text-purple-400",
            titleCls: "text-purple-300",
          },
        };

        function renderDynamicRecs(recs) {
          if (!dynamicRecsEl || !Array.isArray(recs) || recs.length === 0) return;
          dynamicRecsEl.innerHTML = recs
            .map((r) => {
              const st = TONE_STYLES[r.tone] || TONE_STYLES.blue;
              return (
                '<div class="p-3 rounded-xl border flex items-start gap-2.5 ' + st.box + '">' +
                  '<i data-lucide="' + st.icon + '" class="w-4 h-4 shrink-0 mt-0.5 ' + st.iconCls + '"></i>' +
                  '<div>' +
                    '<h4 class="text-xs font-bold ' + st.titleCls + '">' + esc(r.title) + '</h4>' +
                    '<p class="text-[11px] text-stone-300 leading-snug mt-0.5">' + esc(r.detail) + '</p>' +
                  '</div>' +
                '</div>'
              );
            })
            .join("");
          if (window.lucide) lucide.createIcons();
        }

        if (reanalyzeBtn) {
          reanalyzeBtn.addEventListener("click", async () => {
            if (isSending) return;
            chatHistory.push({
              id: String(Date.now()),
              role: "user",
              content: "Re-analizar negocio con IA: balance contable, Domicilios vs Recoger y recomendaciones prioritarias.",
              time: new Date(),
            });
            isSending = true;
            reanalyzeBtn.disabled = true;
            reanalyzeBtn.classList.add("opacity-70");
            renderChat();

            try {
              const res = await fetch("/admin/ai-analytics/insights", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  period: DATA.period,
                  kitchen: DATA.kitchenFilter,
                }),
              });
              const json = await res.json();
              if (Array.isArray(json.recommendations)) {
                renderDynamicRecs(json.recommendations);
              }
              chatHistory.push({
                id: String(Date.now() + 1),
                role: "assistant",
                content: json.summaryReply || "Diagnóstico actualizado.",
                time: new Date(),
              });
            } catch {
              chatHistory.push({
                id: String(Date.now() + 1),
                role: "assistant",
                content: "Error de conexión al re-analizar el negocio con la IA.",
                time: new Date(),
              });
            } finally {
              isSending = false;
              reanalyzeBtn.disabled = false;
              reanalyzeBtn.classList.remove("opacity-70");
              renderChat();
            }
          });
        }
        if (voiceBtn) {
          voiceBtn.addEventListener("click", () => {
            const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SR) {
              alert("Tu navegador no soporta dictado por voz.");
              return;
            }
            const rec = new SR();
            rec.lang = "es-CO";
            rec.interimResults = false;
            voiceBtn.classList.add("border-rose-500", "text-rose-400");
            rec.onend = () => voiceBtn.classList.remove("border-rose-500", "text-rose-400");
            rec.onerror = () => voiceBtn.classList.remove("border-rose-500", "text-rose-400");
            rec.onresult = (ev) => {
              const t = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
              if (t && chatInput) chatInput.value = t;
            };
            rec.start();
          });
        }

        renderChat();
        initChartsForTab(currentTab);
      })();
    </script>
  `;
}
