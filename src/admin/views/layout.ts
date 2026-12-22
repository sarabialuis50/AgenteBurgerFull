import { escapeHtml } from "../../public/privacy";
import { userCan, type AdminSessionUser } from "../permissions";
import { normalizePlan, planAllowsSection, type PlanId } from "../../plans";

export type AdminTab =
  | "overview"
  | "conversations"
  | "menu"
  | "tables"
  | "reservations"
  | "orders"
  | "customers"
  | "payments"
  | "kb"
  | "agent-settings"
  | "improvements"
  | "connections"
  | "settings"
  | "users"
  | "metrics"
  | "ai-analytics"
  | "costs";

interface NavItem {
  id: AdminTab | string;
  label: string;
  href: string;
  icon: string;
  external?: boolean;
  badge?: "Pro" | "Plus";
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: "Inicio",
    items: [
      { id: "overview", label: "Resumen", href: "/admin/overview", icon: "layout-dashboard" },
    ],
  },
  {
    title: "Operación diaria",
    items: [
      { id: "conversations", label: "Chats", href: "/admin/conversations", icon: "messages-square" },
      { id: "menu", label: "Menú", href: "/admin/menu", icon: "utensils" },
      { id: "tables", label: "Mesas", href: "/admin/tables", icon: "armchair", badge: "Pro" },
      { id: "orders", label: "Pedidos", href: "/admin/orders", icon: "shopping-bag" },
      { id: "customers", label: "Clientes", href: "/admin/customers", icon: "users-round" },
      { id: "reservations", label: "Reservas", href: "/admin/reservations", icon: "calendar-check", badge: "Pro" },
    ],
  },
  {
    title: "Mi agente",
    items: [
      { id: "agent-settings", label: "Ajustes", href: "/admin/agent-settings", icon: "settings-2" },
      { id: "improvements", label: "Mejoras", href: "/admin/improvements", icon: "sparkles" },
      { id: "connections", label: "Conexiones", href: "/admin/connections", icon: "plug-zap" },
      { id: "kb", label: "Conocimiento", href: "/admin/kb", icon: "book-open" },
      { id: "payments", label: "Medios de pago", href: "/admin/payments", icon: "credit-card" },
    ],
  },
  {
    title: "Análisis",
    items: [
      { id: "costs", label: "Costos", href: "/admin/costs", icon: "receipt" },
      { id: "metrics", label: "Métricas", href: "/admin/metrics", icon: "bar-chart-3" },
      { id: "ai-analytics", label: "Análisis IA", href: "/admin/ai-analytics", icon: "brain-circuit" },
    ],
  },
  {
    title: "Pantallas KDS",
    items: [
      { id: "kds-local", label: "Cocina Local", href: "/cocina/local", icon: "store", external: true, badge: "Plus" },
      { id: "kds-oculta", label: "Cocina Oculta", href: "/cocina/oculta", icon: "flame", external: true, badge: "Plus" },
    ],
  },
];

const SETTINGS_ITEM: NavItem = {
  id: "settings",
  label: "Configuración",
  href: "/admin/settings",
  icon: "sliders-horizontal",
};

const USERS_ITEM: NavItem = {
  id: "users",
  label: "Usuarios",
  href: "/admin/users",
  icon: "users",
};

const BASE_STYLE = `<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background-color: #ffffff;
    color: #1c1917;
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  a { text-decoration: none; }
  @layer base {
    a { color: inherit; }
  }
  button, input, select, textarea { font-family: inherit; }
  #admin-sidebar {
    color: #f5f5f4;
  }
  #admin-shell input, #admin-shell select, #admin-shell textarea {
    color: #1c1917;
    background-color: #ffffff;
  }
  #admin-shell ::placeholder {
    color: #78716c;
  }
  table { border-collapse: collapse; width: 100%; }
  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-track { background: #f5f5f4; }
  ::-webkit-scrollbar-thumb { background: #d6d3d1; border-radius: 4px; }
  ::-webkit-scrollbar-thumb:hover { background: #ea580c; }

  /* Tema claro en contenido principal (barra lateral izquierda se mantiene oscura) */
  #admin-shell {
    background-color: #f8f9fa;
    color: #1c1917;
  }
  #admin-header {
    background-color: rgba(255, 255, 255, 0.94);
    border-color: #e7e5e4;
  }
  #admin-sidebar-toggle-floating {
    background-color: #ffffff;
    border-color: #e7e5e4;
    color: #44403c;
  }

  #admin-shell .bg-stone-950,
  #admin-shell .bg-stone-950\\/90,
  #admin-shell .bg-stone-950\\/80,
  #admin-shell .bg-stone-950\\/70,
  #admin-shell .bg-stone-950\\/60,
  #admin-shell .bg-stone-950\\/40 {
    background-color: #f5f5f4;
  }
  #admin-shell .bg-stone-900,
  #admin-shell .bg-stone-900\\/95,
  #admin-shell .bg-stone-900\\/90,
  #admin-shell .bg-stone-900\\/60,
  #admin-shell .bg-stone-900\\/50,
  #admin-toast-container .bg-stone-900 {
    background-color: #ffffff;
  }
  #admin-shell .bg-stone-800,
  #admin-shell .bg-stone-800\\/80,
  #admin-shell .bg-stone-800\\/70,
  #admin-shell .bg-stone-800\\/60,
  #admin-shell .bg-stone-800\\/40,
  #admin-shell .bg-stone-800\\/30,
  #admin-toast-container .bg-stone-800 {
    background-color: #e7e5e4;
  }
  #admin-shell .bg-stone-700,
  #admin-shell .bg-stone-700\\/40 {
    background-color: #e7e5e4;
  }
  #admin-shell .to-stone-900 {
    --tw-gradient-to: #ffffff;
  }
  #admin-shell .via-stone-900 {
    --tw-gradient-via: #ffffff;
  }

  #admin-shell .border-stone-800,
  #admin-shell .border-stone-800\\/80,
  #admin-shell .border-stone-800\\/70,
  #admin-shell .border-stone-800\\/60,
  #admin-toast-container .border-stone-800 {
    border-color: #e7e5e4;
  }
  #admin-shell .border-stone-700,
  #admin-shell .border-stone-700\\/70,
  #admin-toast-container .border-stone-700 {
    border-color: #d6d3d1;
  }
  #admin-shell .border-stone-600,
  #admin-shell .border-stone-600\\/40 {
    border-color: #a8a29e;
  }
  #admin-shell .border-white\\/75 {
    border-color: #d6d3d1;
  }
  #admin-shell .divide-stone-800\\/80 > :not(:last-child),
  #admin-shell .divide-stone-800\\/70 > :not(:last-child) {
    border-color: #e7e5e4;
  }

  #admin-shell .text-stone-100,
  #admin-toast-container .text-stone-100 {
    color: #1c1917;
  }
  #admin-shell .text-stone-200,
  #admin-toast-container .text-stone-200 {
    color: #292524;
  }
  #admin-shell .text-stone-300,
  #admin-toast-container .text-stone-300 {
    color: #44403c;
  }
  #admin-shell .text-stone-400,
  #admin-toast-container .text-stone-400 {
    color: #57534e;
  }
  #admin-shell .text-stone-500 {
    color: #78716c;
  }

  /* Contraste legible de textos de acento sobre fondo claro */
  #admin-shell .text-orange-200,
  #admin-shell .text-orange-300,
  #admin-shell .text-orange-400 { color: #c2410c; }
  #admin-shell .text-emerald-200,
  #admin-shell .text-emerald-300,
  #admin-shell .text-emerald-400 { color: #047857; }
  #admin-shell .text-amber-200,
  #admin-shell .text-amber-300,
  #admin-shell .text-amber-400 { color: #b45309; }
  #admin-shell .text-sky-200,
  #admin-shell .text-sky-300,
  #admin-shell .text-sky-400 { color: #0369a1; }
  #admin-shell .text-rose-200,
  #admin-shell .text-rose-300,
  #admin-shell .text-rose-400 { color: #be123c; }
  #admin-shell .text-indigo-200,
  #admin-shell .text-indigo-300,
  #admin-shell .text-indigo-400 { color: #4338ca; }
  #admin-shell .text-violet-200,
  #admin-shell .text-violet-300,
  #admin-shell .text-violet-400 { color: #6d28d9; }
  #admin-shell .text-blue-200,
  #admin-shell .text-blue-300,
  #admin-shell .text-blue-400 { color: #1d4ed8; }
  #admin-shell .text-purple-200,
  #admin-shell .text-purple-300,
  #admin-shell .text-purple-400 { color: #7e22ce; }
  #admin-shell .text-cyan-200,
  #admin-shell .text-cyan-300,
  #admin-shell .text-cyan-400 { color: #0e7490; }

  #admin-shell .hover\\:bg-stone-800:hover,
  #admin-shell .hover\\:bg-stone-800\\/60:hover,
  #admin-shell .hover\\:bg-stone-800\\/50:hover,
  #admin-shell .hover\\:bg-stone-700:hover {
    background-color: #e7e5e4;
  }
  #admin-shell .hover\\:text-stone-100:hover,
  #admin-shell .hover\\:text-stone-200:hover {
    color: #1c1917;
  }
  #admin-shell .hover\\:border-stone-700:hover {
    border-color: #a8a29e;
  }
  #admin-shell .hover\\:text-emerald-200:hover {
    color: #065f46;
  }

  #admin-shell { transition: padding-left .18s ease; }
  #admin-sidebar { transition: width .18s ease; }
  #admin-sidebar-toggle-floating { display: none; }
  .sidebar-rail-only { display: none; }
  @media (min-width: 768px) {
    html.sidebar-collapsed #admin-sidebar { width: 4rem; overflow-x: hidden; }
    html.sidebar-collapsed #admin-sidebar .sidebar-logo,
    html.sidebar-collapsed #admin-sidebar .sidebar-brand-text,
    html.sidebar-collapsed #admin-sidebar .sidebar-label,
    html.sidebar-collapsed #admin-sidebar .sidebar-badge,
    html.sidebar-collapsed #admin-sidebar .sidebar-section-title,
    html.sidebar-collapsed #admin-sidebar .sidebar-profile-text,
    html.sidebar-collapsed #admin-sidebar .sidebar-footer-links { display: none; }
    html.sidebar-collapsed #admin-sidebar .sidebar-header { justify-content: center; padding-left: 0; padding-right: 0; }
    html.sidebar-collapsed #admin-sidebar nav { padding-left: .5rem; padding-right: .5rem; }
    html.sidebar-collapsed #admin-sidebar nav a { justify-content: center; padding: .5rem 0; border-left-width: 0; border-radius: .5rem; }
    html.sidebar-collapsed #admin-sidebar .sidebar-profile { justify-content: center; padding-left: 0; padding-right: 0; }
    html.sidebar-collapsed #admin-sidebar .sidebar-rail-only { display: flex; }
    html.sidebar-collapsed #admin-sidebar .sidebar-section + .sidebar-section { border-top: 1px solid #292524; padding-top: .35rem; }
    html.sidebar-collapsed #admin-shell { padding-left: 4rem !important; }
  }
  @media (max-width: 767.98px) {
    html.sidebar-collapsed #admin-sidebar { display: none; }
    html.sidebar-collapsed #admin-sidebar-toggle-floating { display: inline-flex; }
    html.sidebar-collapsed #admin-header { padding-left: 3.75rem; }
  }
</style>`;

function findBreadcrumb(activeTab: AdminTab, fallbackTitle: string): { group: string; label: string } {
  for (const sec of NAV_SECTIONS) {
    const found = sec.items.find((i) => i.id === activeTab);
    if (found) return { group: sec.title, label: found.label };
  }
  if (activeTab === SETTINGS_ITEM.id) {
    return { group: "Sistema", label: SETTINGS_ITEM.label };
  }
  if (activeTab === USERS_ITEM.id) {
    return { group: "Sistema", label: USERS_ITEM.label };
  }
  return { group: "Panel", label: fallbackTitle };
}

export function renderAdminLayout(opts: {
  title: string;
  activeTab: AdminTab;
  restaurantName: string;
  plan?: PlanId;
  body: string;
  extraHead?: string;
  botActive?: boolean;
  user?: AdminSessionUser;
}): string {
  const botDisplayName = `${opts.restaurantName} Bot`;
  const crumb = findBreadcrumb(opts.activeTab, opts.title);
  const isBotOnline = opts.botActive !== false;
  const plan = normalizePlan(opts.plan);
  const can = (sec: string) => userCan(opts.user, sec);
  const planAllows = (sec: string) => planAllowsSection(plan, sec);

  const renderItem = (item: NavItem, bold = false) => {
    const active = item.id === opts.activeTab;
    const locked = !planAllows(String(item.id));
    const cls = active
      ? "bg-orange-500/15 text-orange-400 border-l-2 border-orange-500 font-semibold"
      : `text-stone-300 hover:bg-stone-800/70 hover:text-stone-100 border-l-2 border-transparent ${bold ? "font-semibold" : "font-medium"}`;
    const badgeHtml =
      item.badge === "Plus"
        ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none bg-[#00d9ff]/20 text-[#5ceeff] border border-[#00d9ff]/40 shrink-0">Plus</span>`
        : item.badge === "Pro"
          ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none bg-orange-500/20 text-orange-300 border border-orange-500/40 shrink-0">Pro</span>`
          : "";
    return `<a href="${item.href}"${item.external && !locked ? ' target="_blank"' : ""} title="${escapeHtml(item.label)}${locked ? " (bloqueado por tu plan)" : ""}" class="flex items-center gap-2.5 px-3 py-1.5 rounded-r-lg text-[13px] transition ${cls} ${locked ? "opacity-65" : ""}">
      <i data-lucide="${item.icon}" class="w-4 h-4 shrink-0 ${active ? "text-orange-400" : "text-stone-400"}"></i>
      <span class="truncate sidebar-label">${escapeHtml(item.label)}</span>
      ${badgeHtml ? `<span class="sidebar-badge inline-flex items-center">${badgeHtml}</span>` : ""}
      ${
        locked
          ? '<i data-lucide="lock" class="ml-auto w-3 h-3 text-stone-500 shrink-0 sidebar-badge"></i>'
          : item.external
            ? '<span class="ml-auto text-[10px] text-stone-500 shrink-0 sidebar-badge">↗</span>'
            : ""
      }
    </a>`;
  };

  const sectionsHtml = NAV_SECTIONS.map((sec) => {
    const visibleItems = sec.items.filter((item) => can(item.id));
    if (visibleItems.length === 0) return "";
    return `<div class="mb-3 sidebar-section">
      <div class="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500 sidebar-section-title">${escapeHtml(sec.title)}</div>
      <div class="space-y-0.5">
        ${visibleItems.map((item) => renderItem(item)).join("")}
      </div>
    </div>`;
  }).join("");

  const systemItems: string[] = [];
  if (can(USERS_ITEM.id)) systemItems.push(renderItem(USERS_ITEM, true));
  if (can(SETTINGS_ITEM.id)) systemItems.push(renderItem(SETTINGS_ITEM, true));
  const systemSectionHtml =
    systemItems.length > 0
      ? `<div class="mt-2 pt-2 border-t border-stone-800/80 space-y-0.5">${systemItems.join("")}</div>`
      : "";

  const canHandoffNotif = can("conversations") || can("overview");
  const canOrdersNotif = can("orders");
  const canReservationsNotif = can("reservations") && planAllows("reservations");
  const canAnyNotif = canHandoffNotif || canOrdersNotif || canReservationsNotif;

  const profileTitle = opts.user ? opts.user.displayName : botDisplayName;
  const profileSub = opts.user ? `${opts.user.roleLabel} · @${opts.user.username}` : "Sesión activa";

  const botPillInner = `<span class="w-2 h-2 rounded-full ${isBotOnline ? "bg-emerald-400" : "bg-amber-400"}"></span>
          <span>${isBotOnline ? "BOT EN LÍNEA" : "BOT EN PAUSA"}</span>`;
  const botPillHtml = can("agent-settings")
    ? `<a href="/admin/agent-settings" class="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-stone-900 border border-stone-800 hover:border-stone-700 text-[11px] font-mono text-stone-200 shrink-0 transition">${botPillInner}</a>`
    : `<span class="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-stone-900 border border-stone-800 text-[11px] font-mono text-stone-200 shrink-0">${botPillInner}</span>`;

  const refreshTab = String(opts.activeTab);
  const showRefreshBtn =
    (refreshTab === "orders" ||
      refreshTab === "conversations" ||
      refreshTab === "tables" ||
      refreshTab === "reservations") &&
    planAllows(refreshTab);
  const refreshTitle =
    refreshTab === "orders"
      ? "Actualizar estado de pedidos"
      : refreshTab === "conversations"
        ? "Actualizar chats"
        : refreshTab === "tables"
          ? "Actualizar mesas"
          : refreshTab === "reservations"
            ? "Actualizar reservas"
            : "Actualizar";
  const ordersRefreshBtnHtml = showRefreshBtn
    ? `<button type="button" id="admin-orders-refresh-btn" data-rerun-scripts="${refreshTab === "orders" ? "0" : "1"}" title="${refreshTitle}"
          class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 hover:border-orange-500/60 text-stone-300 hover:text-orange-300 cursor-pointer transition">
          <i data-lucide="refresh-cw" class="w-4 h-4"></i>
        </button>`
    : "";

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(opts.title)} · ${escapeHtml(opts.restaurantName)}</title>
  <script>
    (function () {
      try {
        var saved = localStorage.getItem("admin_sidebar_collapsed");
        var collapsed = saved === null
          ? window.matchMedia("(max-width: 1023px)").matches
          : saved === "1";
        if (collapsed) document.documentElement.classList.add("sidebar-collapsed");
      } catch (e) {}
    })();
  </script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  ${BASE_STYLE}
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <script src="https://unpkg.com/lucide@latest"></script>
  ${opts.extraHead ?? ""}
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen">
  <button type="button" id="admin-sidebar-toggle-floating" title="Mostrar barra lateral (Ctrl+Shift+S)"
    aria-label="Mostrar barra lateral" aria-controls="admin-sidebar" aria-expanded="false"
    class="fixed top-2.5 left-3 z-50 items-center justify-center w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 hover:border-orange-500/60 text-stone-300 hover:text-orange-300 cursor-pointer shadow-lg transition">
    <i data-lucide="panel-left" class="w-4 h-4"></i>
  </button>
  <aside id="admin-sidebar" class="w-full md:fixed md:inset-y-0 md:left-0 md:w-64 md:h-screen bg-stone-900 border-b md:border-b-0 md:border-r border-stone-800 flex flex-col z-40">
    <div class="px-4 py-3.5 border-b border-stone-800 shrink-0 flex items-center gap-3 sidebar-header">
      <div class="w-9 h-9 rounded-lg bg-orange-600/20 border border-orange-500/40 flex items-center justify-center shrink-0 text-orange-400 font-mono font-bold text-sm sidebar-logo">
        &gt;_
      </div>
      <div class="min-w-0 flex-1 sidebar-brand-text">
        <div class="text-sm font-bold text-stone-100 truncate">${escapeHtml(botDisplayName)}</div>
        <div class="text-[9px] font-mono uppercase tracking-[0.08em] text-stone-400 truncate">Panel · Restaurante</div>
      </div>
      <button type="button" id="admin-sidebar-toggle" title="Ocultar barra lateral (Ctrl+Shift+S)"
        aria-label="Ocultar barra lateral" aria-controls="admin-sidebar" aria-expanded="true"
        class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-stone-950 border border-stone-700 hover:border-orange-500/60 text-stone-300 hover:text-orange-300 cursor-pointer transition shrink-0">
        <i data-lucide="panel-left" class="w-4 h-4"></i>
      </button>
    </div>

    <nav class="flex-1 md:overflow-y-auto px-2.5 py-2">
      ${sectionsHtml}
      ${systemSectionHtml}
    </nav>

    <div class="shrink-0 border-t border-stone-800 p-3 space-y-2.5 bg-stone-900/95">
      <div class="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-stone-950/80 border border-stone-800 sidebar-profile">
        <div class="w-7 h-7 rounded-md bg-orange-500/15 border border-orange-500/30 flex items-center justify-center shrink-0 text-orange-400">
          <i data-lucide="user-check" class="w-3.5 h-3.5"></i>
        </div>
        <div class="min-w-0 flex-1 sidebar-profile-text">
          <div class="text-xs font-semibold text-stone-100 truncate">${escapeHtml(profileTitle)}</div>
          <div class="flex items-center gap-1.5 text-[10px] text-emerald-400">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
            <span class="truncate">${escapeHtml(profileSub)}</span>
          </div>
        </div>
      </div>
      <a href="/admin/logout" title="Salir" aria-label="Salir" class="sidebar-rail-only items-center justify-center w-full py-2 rounded-lg bg-stone-950/80 border border-stone-800 text-stone-400 hover:text-rose-300 transition">
        <i data-lucide="log-out" class="w-4 h-4"></i>
      </a>
      <div class="flex items-center justify-between px-1 text-[11px] text-stone-400 sidebar-footer-links">
        <a href="/privacidad" target="_blank" class="hover:text-stone-200 underline">Privacidad</a>
        <a href="/admin/logout" class="hover:text-red-400">Salir</a>
      </div>
    </div>
  </aside>

  <div id="admin-shell" class="md:pl-64 min-h-screen flex flex-col">
    <header id="admin-header" class="sticky top-0 z-30 bg-stone-950/90 backdrop-blur border-b border-stone-800/80 px-5 md:px-8 py-3 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="text-[10px] font-mono uppercase tracking-[0.16em] text-stone-500 truncate">${escapeHtml(crumb.group)} / ${escapeHtml(crumb.label)}</div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        ${ordersRefreshBtnHtml}
        ${
          canAnyNotif
            ? `<button type="button" id="admin-sound-btn" title="Activar o silenciar sonido de alertas"
                class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-emerald-400 cursor-pointer transition">
                <i data-lucide="volume-2" class="w-4 h-4"></i>
              </button>

              <div id="admin-notif-wrap" class="relative">
                <button type="button" id="admin-notif-btn" title="Alertas de transferencia a humano, pedidos y reservas"
                  class="relative inline-flex items-center justify-center w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-stone-200 cursor-pointer transition">
                  <i data-lucide="bell" class="w-4 h-4"></i>
                  <span id="admin-notif-badge" class="hidden absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow">0</span>
                </button>

                <div id="admin-notif-dropdown" class="hidden absolute right-0 top-full mt-2 w-[360px] max-w-[calc(100vw-2rem)] bg-stone-900 border border-stone-700 rounded-xl shadow-2xl overflow-hidden z-50">
                  <div class="px-3.5 py-2.5 border-b border-stone-800 flex items-center justify-between gap-2 bg-stone-950/80">
                    <span class="text-xs font-bold text-stone-100">Notificaciones del Panel</span>
                    <div class="flex items-center gap-2 text-[11px]">
                      <button type="button" id="admin-notif-test-sound" class="text-stone-400 hover:text-stone-100 cursor-pointer">Probar sonido</button>
                      <span class="text-stone-700">·</span>
                      <button type="button" id="admin-notif-mark-read" class="text-orange-400 hover:text-orange-300 font-semibold cursor-pointer">Marcar vistas</button>
                    </div>
                  </div>

                  <div class="px-2.5 py-2 border-b border-stone-800 flex items-center gap-1.5 bg-stone-900/90 text-[10px] font-semibold">
                    <button type="button" data-notif-filter="all" class="notif-filter-btn px-2 py-1 rounded-md bg-orange-500/20 text-orange-300 border border-orange-500/40 cursor-pointer">Todas <span data-notif-count="all">0</span></button>
                    ${canHandoffNotif ? `<button type="button" data-notif-filter="handoff" class="notif-filter-btn px-2 py-1 rounded-md bg-stone-800 text-stone-300 border border-stone-700 cursor-pointer">Humano <span data-notif-count="handoff">0</span></button>` : ""}
                    ${canOrdersNotif ? `<button type="button" data-notif-filter="order" class="notif-filter-btn px-2 py-1 rounded-md bg-stone-800 text-stone-300 border border-stone-700 cursor-pointer">Pedidos <span data-notif-count="order">0</span></button>` : ""}
                    ${canReservationsNotif ? `<button type="button" data-notif-filter="reservation" class="notif-filter-btn px-2 py-1 rounded-md bg-stone-800 text-stone-300 border border-stone-700 cursor-pointer">Reservas <span data-notif-count="reservation">0</span></button>` : ""}
                  </div>

                  <div id="admin-notif-list" class="max-h-96 overflow-y-auto divide-y divide-stone-800/80">
                    <div class="p-6 text-center text-xs text-stone-400">Cargando notificaciones...</div>
                  </div>

                  ${
                    can("settings")
                      ? `<div class="px-3.5 py-2 border-t border-stone-800 bg-stone-950/70 flex items-center justify-between text-[11px]">
                          <a href="/admin/settings#alertas-externas" class="text-stone-400 hover:text-orange-300 underline">Configurar alertas externas (Solo transferencia a humano) →</a>
                        </div>`
                      : ""
                  }
                </div>
              </div>`
            : ""
        }

        ${botPillHtml}
      </div>
    </header>

    <main class="flex-1 p-5 md:p-8 max-w-6xl w-full mx-auto">
      ${opts.body}
    </main>
  </div>

  <div id="admin-toast-container" class="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"></div>

  <script>
    (function () {
      var SOUND_KEY = "admin_notif_sound";
      var SEEN_KEY = "admin_notif_seen_ids";
      var soundBtn = document.getElementById("admin-sound-btn");
      var wrap = document.getElementById("admin-notif-wrap");
      var btn = document.getElementById("admin-notif-btn");
      var badge = document.getElementById("admin-notif-badge");
      var dropdown = document.getElementById("admin-notif-dropdown");
      var listEl = document.getElementById("admin-notif-list");
      var markReadBtn = document.getElementById("admin-notif-mark-read");
      var testSoundBtn = document.getElementById("admin-notif-test-sound");
      var toastBox = document.getElementById("admin-toast-container");

      var currentFilter = "all";
      var latestItems = [];
      var latestCounts = { handoffs: 0, orders: 0, reservations: 0, total: 0 };
      var initialized = false;
      var knownIds = {};

      function isSoundOn() {
        try { return localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) { return true; }
      }
      function setSoundOn(on) {
        try { localStorage.setItem(SOUND_KEY, on ? "1" : "0"); } catch (e) {}
        renderSoundBtn();
      }
      function renderSoundBtn() {
        if (!soundBtn) return;
        var on = isSoundOn();
        soundBtn.innerHTML = '<i data-lucide="' + (on ? "volume-2" : "volume-x") + '" class="w-4 h-4"></i>';
        soundBtn.className = "inline-flex items-center justify-center w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 cursor-pointer transition " + (on ? "text-emerald-400" : "text-stone-500");
        if (window.lucide) lucide.createIcons();
      }

      function getSeenMap() {
        try {
          var arr = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
          var map = {};
          if (Array.isArray(arr)) {
            for (var i = 0; i < arr.length; i++) map[String(arr[i])] = true;
          }
          return map;
        } catch (e) { return {}; }
      }
      function saveSeenMap(map) {
        try {
          var keys = Object.keys(map).slice(-150);
          localStorage.setItem(SEEN_KEY, JSON.stringify(keys));
        } catch (e) {}
      }
      function markSeen(id) {
        var map = getSeenMap();
        map[id] = true;
        saveSeenMap(map);
      }

      function esc(s) {
        return String(s == null ? "" : s)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function relTime(ts) {
        var diffSec = Math.max(0, Math.floor((Date.now() - Number(ts || 0)) / 1000));
        if (diffSec < 60) return "ahora";
        var min = Math.floor(diffSec / 60);
        if (min < 60) return "hace " + min + " min";
        var hr = Math.floor(min / 60);
        if (hr < 24) return "hace " + hr + " h";
        return new Date(ts).toLocaleDateString("es-CO");
      }

      function kindStyle(kind) {
        if (kind === "handoff") {
          return {
            icon: "user-check",
            iconCls: "bg-rose-500/20 text-rose-300 border-rose-500/40",
            badgeCls: "bg-rose-500/15 text-rose-300 border-rose-500/35",
            toastBorder: "border-rose-500/50",
          };
        }
        if (kind === "order") {
          return {
            icon: "shopping-bag",
            iconCls: "bg-orange-500/20 text-orange-300 border-orange-500/40",
            badgeCls: "bg-orange-500/15 text-orange-300 border-orange-500/35",
            toastBorder: "border-orange-500/50",
          };
        }
        return {
          icon: "calendar-check",
          iconCls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
          badgeCls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
          toastBorder: "border-emerald-500/50",
        };
      }

      function playChime(kind) {
        if (!isSoundOn()) return;
        try {
          var AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          var ctx = new AudioCtx();
          var tones = kind === "handoff" ? [880, 660, 880] : [587, 784];
          var now = ctx.currentTime;
          for (var i = 0; i < tones.length; i++) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = kind === "handoff" ? "triangle" : "sine";
            osc.frequency.setValueAtTime(tones[i], now + i * 0.14);
            gain.gain.setValueAtTime(0.001, now + i * 0.14);
            gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.14 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.12);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + i * 0.14);
            osc.stop(now + i * 0.14 + 0.13);
          }
        } catch (e) {}
      }

      function showToast(item) {
        if (!toastBox) return;
        var st = kindStyle(item.kind);
        var toast = document.createElement("div");
        toast.className = "pointer-events-auto bg-stone-900 border " + st.toastBorder + " rounded-xl p-3.5 shadow-2xl flex items-start gap-3 transition";
        toast.innerHTML =
          '<div class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ' + st.iconCls + '"><i data-lucide="' + st.icon + '" class="w-4 h-4"></i></div>' +
          '<a href="' + esc(item.href) + '" class="min-w-0 flex-1 block">' +
            '<div class="flex items-center justify-between gap-2">' +
              '<span class="text-xs font-bold text-stone-100 truncate">' + esc(item.title) + '</span>' +
            '</div>' +
            '<p class="text-[11px] text-stone-300 truncate mt-0.5">' + esc(item.subtitle) + '</p>' +
            '<span class="inline-block mt-1 text-[10px] font-mono px-1.5 py-0.5 rounded border ' + st.badgeCls + '">' + esc(item.badge) + '</span>' +
          '</a>' +
          '<button type="button" class="toast-close text-stone-500 hover:text-stone-200 text-sm leading-none px-1 cursor-pointer">&times;</button>';
        var closeBtn = toast.querySelector(".toast-close");
        if (closeBtn) closeBtn.addEventListener("click", function () { toast.remove(); });
        var link = toast.querySelector("a");
        if (link) link.addEventListener("click", function () { markSeen(item.id); });
        toastBox.appendChild(toast);
        if (window.lucide) lucide.createIcons();
        setTimeout(function () { if (toast.parentNode) toast.remove(); }, 10000);
      }

      function renderFeed() {
        var seen = getSeenMap();
        var unread = 0;
        for (var i = 0; i < latestItems.length; i++) {
          if (!seen[latestItems[i].id]) unread++;
        }
        if (badge) {
          if (unread > 0) {
            badge.textContent = unread > 99 ? "99+" : String(unread);
            badge.classList.remove("hidden");
          } else {
            badge.classList.add("hidden");
          }
        }

        var countAllEl = document.querySelector('[data-notif-count="all"]');
        var countHandoffEl = document.querySelector('[data-notif-count="handoff"]');
        var countOrderEl = document.querySelector('[data-notif-count="order"]');
        var countResEl = document.querySelector('[data-notif-count="reservation"]');
        if (countAllEl) countAllEl.textContent = String(latestCounts.total || 0);
        if (countHandoffEl) countHandoffEl.textContent = String(latestCounts.handoffs || 0);
        if (countOrderEl) countOrderEl.textContent = String(latestCounts.orders || 0);
        if (countResEl) countResEl.textContent = String(latestCounts.reservations || 0);

        document.querySelectorAll(".notif-filter-btn").forEach(function (fb) {
          var active = fb.getAttribute("data-notif-filter") === currentFilter;
          fb.className = "notif-filter-btn px-2 py-1 rounded-md border cursor-pointer " +
            (active ? "bg-orange-500/20 text-orange-300 border-orange-500/40" : "bg-stone-800 text-stone-300 border-stone-700 hover:text-stone-100");
        });

        if (!listEl) return;
        var filtered = currentFilter === "all"
          ? latestItems
          : latestItems.filter(function (x) { return x.kind === currentFilter; });

        if (filtered.length === 0) {
          listEl.innerHTML = '<div class="p-6 text-center text-xs text-stone-400">Sin notificaciones pendientes en esta categoría.</div>';
          return;
        }

        listEl.innerHTML = filtered
          .map(function (it) {
            var st = kindStyle(it.kind);
            var isNew = !seen[it.id];
            return '<a href="' + esc(it.href) + '" data-notif-item="' + esc(it.id) + '" class="flex items-start gap-2.5 p-3 hover:bg-stone-800/60 transition ' + (isNew ? "bg-stone-800/30" : "") + '">' +
              '<div class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ' + st.iconCls + '"><i data-lucide="' + st.icon + '" class="w-4 h-4"></i></div>' +
              '<div class="min-w-0 flex-1">' +
                '<div class="flex items-center justify-between gap-2">' +
                  '<span class="text-xs font-semibold text-stone-100 truncate">' + esc(it.title) + '</span>' +
                  (isNew ? '<span class="w-2 h-2 rounded-full bg-rose-400 shrink-0"></span>' : '') +
                '</div>' +
                '<p class="text-[11px] text-stone-400 truncate mt-0.5">' + esc(it.subtitle) + '</p>' +
                '<div class="flex items-center justify-between gap-2 mt-1">' +
                  '<span class="text-[10px] font-mono px-1.5 py-0.5 rounded border ' + st.badgeCls + '">' + esc(it.badge) + '</span>' +
                  '<span class="text-[10px] text-stone-500">' + esc(relTime(it.createdAt)) + '</span>' +
                '</div>' +
              '</div>' +
            '</a>';
          })
          .join("");

        listEl.querySelectorAll("[data-notif-item]").forEach(function (a) {
          a.addEventListener("click", function () {
            markSeen(a.getAttribute("data-notif-item"));
          });
        });
        if (window.lucide) lucide.createIcons();
      }

      async function pollFeed() {
        try {
          var res = await fetch("/admin/notifications/feed", { cache: "no-store" });
          if (!res.ok) return;
          var data = await res.json();
          latestItems = Array.isArray(data.items) ? data.items : [];
          latestCounts = data.counts || { handoffs: 0, orders: 0, reservations: 0, total: latestItems.length };

          if (!initialized) {
            for (var i = 0; i < latestItems.length; i++) knownIds[latestItems[i].id] = true;
            initialized = true;
          } else {
            var newItems = [];
            for (var j = 0; j < latestItems.length; j++) {
              if (!knownIds[latestItems[j].id]) {
                knownIds[latestItems[j].id] = true;
                newItems.push(latestItems[j]);
              }
            }
            if (newItems.length > 0) {
              var hasHandoff = newItems.some(function (n) { return n.kind === "handoff"; });
              playChime(hasHandoff ? "handoff" : "order");
              for (var k = 0; k < Math.min(3, newItems.length); k++) {
                showToast(newItems[k]);
              }
            }
          }
          renderFeed();
        } catch (e) {}
      }

      if (soundBtn) {
        renderSoundBtn();
        soundBtn.addEventListener("click", function () {
          setSoundOn(!isSoundOn());
          if (isSoundOn()) playChime("order");
        });
      }

      if (testSoundBtn) {
        testSoundBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          playChime("handoff");
        });
      }

      if (btn && dropdown) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          dropdown.classList.toggle("hidden");
        });
        document.addEventListener("click", function (e) {
          if (wrap && !wrap.contains(e.target)) {
            dropdown.classList.add("hidden");
          }
        });
      }

      if (markReadBtn) {
        markReadBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          var seen = getSeenMap();
          for (var i = 0; i < latestItems.length; i++) seen[latestItems[i].id] = true;
          saveSeenMap(seen);
          renderFeed();
        });
      }

      document.querySelectorAll(".notif-filter-btn").forEach(function (fb) {
        fb.addEventListener("click", function (e) {
          e.stopPropagation();
          currentFilter = fb.getAttribute("data-notif-filter") || "all";
          renderFeed();
        });
      });

      if (btn) {
        pollFeed();
        setInterval(pollFeed, 10000);
      }

      var ordersRefreshBtn = document.getElementById("admin-orders-refresh-btn");
      if (ordersRefreshBtn) {
        ordersRefreshBtn.addEventListener("click", async function () {
          var icon = ordersRefreshBtn.querySelector("svg, i");
          if (icon) icon.classList.add("animate-spin");
          ordersRefreshBtn.disabled = true;
          try {
            var res = await fetch(window.location.href, { cache: "no-store" });
            if (res.ok) {
              var htmlText = await res.text();
              var doc = new DOMParser().parseFromString(htmlText, "text/html");
              var nextMain = doc.querySelector("main");
              var curMain = document.querySelector("main");
              if (nextMain && curMain) {
                curMain.innerHTML = nextMain.innerHTML;
                if (ordersRefreshBtn.getAttribute("data-rerun-scripts") === "1") {
                  curMain.querySelectorAll("script").forEach(function (oldScript) {
                    var fresh = document.createElement("script");
                    if (oldScript.src) fresh.src = oldScript.src;
                    else fresh.textContent = oldScript.textContent;
                    oldScript.parentNode.replaceChild(fresh, oldScript);
                  });
                }
                if (window.lucide) lucide.createIcons();
                if (btn) await pollFeed();
                return;
              }
            }
            window.location.reload();
          } catch (e) {
            window.location.reload();
          } finally {
            var curIcon = ordersRefreshBtn.querySelector("svg, i");
            if (curIcon) curIcon.classList.remove("animate-spin");
            ordersRefreshBtn.disabled = false;
          }
        });
      }
      var SIDEBAR_KEY = "admin_sidebar_collapsed";
      var sidebarToggle = document.getElementById("admin-sidebar-toggle");
      var sidebarToggleFloating = document.getElementById("admin-sidebar-toggle-floating");
      var rootEl = document.documentElement;

      function isSidebarCollapsed() {
        return rootEl.classList.contains("sidebar-collapsed");
      }
      function applySidebarState(collapsed, persist) {
        rootEl.classList.toggle("sidebar-collapsed", collapsed);
        if (sidebarToggle) {
          sidebarToggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
          sidebarToggle.title = (collapsed ? "Mostrar" : "Ocultar") + " barra lateral (Ctrl+Shift+S)";
        }
        if (sidebarToggleFloating) {
          sidebarToggleFloating.setAttribute("aria-expanded", collapsed ? "false" : "true");
        }
        if (persist) {
          try { localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0"); } catch (e) {}
        }
        if (!collapsed && window.innerWidth < 768) window.scrollTo(0, 0);
      }

      if (sidebarToggle || sidebarToggleFloating) {
        applySidebarState(isSidebarCollapsed(), false);
        [sidebarToggle, sidebarToggleFloating].forEach(function (toggleBtn) {
          if (!toggleBtn) return;
          toggleBtn.addEventListener("click", function () {
            applySidebarState(!isSidebarCollapsed(), true);
          });
        });
        document.addEventListener("keydown", function (e) {
          if ((e.ctrlKey || e.metaKey) && e.shiftKey && String(e.key).toLowerCase() === "s") {
            e.preventDefault();
            applySidebarState(!isSidebarCollapsed(), true);
          }
        });
        document.querySelectorAll("#admin-sidebar a").forEach(function (link) {
          link.addEventListener("click", function () {
            if (window.innerWidth < 768) {
              try { localStorage.setItem(SIDEBAR_KEY, "1"); } catch (e) {}
            }
          });
        });
      }
    })();
  </script>
  <script>if (window.lucide) lucide.createIcons();</script>
</body>
</html>`;
}
