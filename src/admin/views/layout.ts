import { escapeHtml } from "../../public/privacy";

export type AdminTab =
  | "overview"
  | "conversations"
  | "menu"
  | "tables"
  | "reservations"
  | "orders"
  | "payments"
  | "kb"
  | "agent-settings"
  | "improvements"
  | "connections"
  | "settings"
  | "metrics"
  | "ai-analytics"
  | "costs";

interface NavItem {
  id: AdminTab | string;
  label: string;
  href: string;
  icon: string;
  external?: boolean;
  badge?: "Basic +" | "Pro" | "Plus";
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
      { id: "ai-analytics", label: "Análisis IA", href: "/admin/ai-analytics", icon: "brain-circuit", badge: "Basic +" },
    ],
  },
  {
    title: "Pantallas KDS",
    items: [
      { id: "kds-oculta", label: "Cocina Oculta", href: "/cocina/oculta", icon: "flame", external: true, badge: "Plus" },
      { id: "kds-local", label: "Cocina Local", href: "/cocina/local", icon: "store", external: true, badge: "Plus" },
    ],
  },
];

const SETTINGS_ITEM: NavItem = {
  id: "settings",
  label: "Configuración",
  href: "/admin/settings",
  icon: "sliders-horizontal",
};

const BASE_STYLE = `<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background-color: #0c0a09;
    color: #f5f5f4;
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  a { color: inherit; text-decoration: none; }
  button, input, select, textarea { font-family: inherit; }
  input, select, textarea {
    color: #f5f5f4;
    background-color: #0c0a09;
  }
  table { border-collapse: collapse; width: 100%; }
  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-track { background: #1c1917; }
  ::-webkit-scrollbar-thumb { background: #44403c; border-radius: 4px; }
  ::-webkit-scrollbar-thumb:hover { background: #ea580c; }
</style>`;

function findBreadcrumb(activeTab: AdminTab, fallbackTitle: string): { group: string; label: string } {
  for (const sec of NAV_SECTIONS) {
    const found = sec.items.find((i) => i.id === activeTab);
    if (found) return { group: sec.title, label: found.label };
  }
  if (activeTab === SETTINGS_ITEM.id) {
    return { group: "Sistema", label: SETTINGS_ITEM.label };
  }
  return { group: "Panel", label: fallbackTitle };
}

export function renderAdminLayout(opts: {
  title: string;
  activeTab: AdminTab;
  restaurantName: string;
  body: string;
  extraHead?: string;
  botActive?: boolean;
}): string {
  const botDisplayName = `${opts.restaurantName} Bot`;
  const crumb = findBreadcrumb(opts.activeTab, opts.title);
  const isBotOnline = opts.botActive !== false;

  const renderItem = (item: NavItem, bold = false) => {
    const active = item.id === opts.activeTab;
    const cls = active
      ? "bg-orange-500/15 text-orange-400 border-l-2 border-orange-500 font-semibold"
      : `text-stone-300 hover:bg-stone-800/70 hover:text-stone-100 border-l-2 border-transparent ${bold ? "font-semibold" : "font-medium"}`;
    const badgeHtml =
      item.badge === "Plus"
        ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none bg-[#00d9ff]/20 text-[#5ceeff] border border-[#00d9ff]/40 shrink-0">Plus</span>`
        : item.badge === "Pro"
          ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none bg-orange-500/20 text-orange-300 border border-orange-500/40 shrink-0">Pro</span>`
          : item.badge === "Basic +"
            ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">Basic +</span>`
            : "";
    return `<a href="${item.href}"${item.external ? ' target="_blank"' : ""} class="flex items-center gap-2.5 px-3 py-1.5 rounded-r-lg text-[13px] transition ${cls}">
      <i data-lucide="${item.icon}" class="w-4 h-4 shrink-0 ${active ? "text-orange-400" : "text-stone-400"}"></i>
      <span class="truncate">${escapeHtml(item.label)}</span>
      ${badgeHtml}
      ${item.external ? '<span class="ml-auto text-[10px] text-stone-500 shrink-0">↗</span>' : ""}
    </a>`;
  };

  const sectionsHtml = NAV_SECTIONS.map(
    (sec) => `<div class="mb-3">
      <div class="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">${escapeHtml(sec.title)}</div>
      <div class="space-y-0.5">
        ${sec.items.map((item) => renderItem(item)).join("")}
      </div>
    </div>`,
  ).join("");

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(opts.title)} · ${escapeHtml(opts.restaurantName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  ${BASE_STYLE}
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <script src="https://unpkg.com/lucide@latest"></script>
  ${opts.extraHead ?? ""}
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen">
  <aside class="w-full md:fixed md:inset-y-0 md:left-0 md:w-64 md:h-screen bg-stone-900 border-b md:border-b-0 md:border-r border-stone-800 flex flex-col z-40">
    <div class="px-4 py-3.5 border-b border-stone-800 shrink-0 flex items-center gap-3">
      <div class="w-9 h-9 rounded-lg bg-orange-600/20 border border-orange-500/40 flex items-center justify-center shrink-0 text-orange-400 font-mono font-bold text-sm">
        &gt;_
      </div>
      <div class="min-w-0">
        <div class="text-sm font-bold text-stone-100 truncate">${escapeHtml(botDisplayName)}</div>
        <div class="text-[10px] font-mono uppercase tracking-[0.14em] text-stone-400">Panel · Restaurante</div>
      </div>
    </div>

    <nav class="flex-1 md:overflow-y-auto px-2.5 py-2">
      ${sectionsHtml}
      <div class="mt-2 pt-2 border-t border-stone-800/80">
        ${renderItem(SETTINGS_ITEM, true)}
      </div>
    </nav>

    <div class="shrink-0 border-t border-stone-800 p-3 space-y-2.5 bg-stone-900/95">
      <div class="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-stone-950/80 border border-stone-800">
        <div class="w-7 h-7 rounded-md bg-orange-500/15 border border-orange-500/30 flex items-center justify-center shrink-0 text-orange-400">
          <i data-lucide="bot" class="w-3.5 h-3.5"></i>
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-semibold text-stone-100 truncate">${escapeHtml(botDisplayName)}</div>
          <div class="flex items-center gap-1.5 text-[10px] text-emerald-400">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
            <span class="truncate">Sesión activa</span>
          </div>
        </div>
      </div>
      <div class="flex items-center justify-between px-1 text-[11px] text-stone-400">
        <a href="/privacidad" target="_blank" class="hover:text-stone-200 underline">Privacidad</a>
        <a href="/admin/logout" class="hover:text-red-400">Salir</a>
      </div>
    </div>
  </aside>

  <div class="md:pl-64 min-h-screen flex flex-col">
    <header class="sticky top-0 z-30 bg-stone-950/90 backdrop-blur border-b border-stone-800/80 px-5 md:px-8 py-3 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="text-[10px] font-mono uppercase tracking-[0.16em] text-stone-500 truncate">${escapeHtml(crumb.group)} / ${escapeHtml(crumb.label)}</div>
      </div>
      <a href="/admin/agent-settings" class="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-stone-900 border border-stone-800 hover:border-stone-700 text-[11px] font-mono text-stone-200 shrink-0 transition">
        <span class="w-2 h-2 rounded-full ${isBotOnline ? "bg-emerald-400" : "bg-amber-400"}"></span>
        <span>${isBotOnline ? "BOT EN LÍNEA" : "BOT EN PAUSA"}</span>
      </a>
    </header>

    <main class="flex-1 p-5 md:p-8 max-w-6xl w-full mx-auto">
      ${opts.body}
    </main>
  </div>

  <script>if (window.lucide) lucide.createIcons();</script>
</body>
</html>`;
}
