import { activeOrdersByTable, TABLE_BUSY_ORDERS_THRESHOLD, type OrderItemStored, type OrderRow } from "../db/orders";
import type { ReservationRow } from "../db/reservations";
import type { RestaurantTableRow } from "../db/tables";
import { escapeHtml } from "../public/privacy";

function parseItems(json: string): OrderItemStored[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function statusMeta(status: string): { label: string; badgeCls: string; cardBorder: string } {
  const s = (status || "nuevo").toLowerCase();
  if (s === "nuevo" || s === "pendiente") {
    return {
      label: "Nuevo",
      badgeCls: "bg-amber-500/20 text-amber-300 border-amber-500/40",
      cardBorder: "border-amber-500/50",
    };
  }
  if (s === "preparando" || s === "en_preparacion") {
    return {
      label: "Preparando",
      badgeCls: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
      cardBorder: "border-indigo-500/50",
    };
  }
  if (s === "listo") {
    return {
      label: "Listo",
      badgeCls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
      cardBorder: "border-emerald-500/50",
    };
  }
  if (s === "entregado") {
    return {
      label: "Entregado",
      badgeCls: "bg-stone-800 text-stone-300 border-stone-700",
      cardBorder: "border-stone-800",
    };
  }
  if (s === "cancelado") {
    return {
      label: "Cancelado",
      badgeCls: "bg-rose-500/15 text-rose-300 border-rose-500/40",
      cardBorder: "border-rose-500/30 opacity-70",
    };
  }
  return {
    label: status,
    badgeCls: "bg-stone-800 text-stone-300 border-stone-700",
    cardBorder: "border-stone-800",
  };
}

function renderOrderCard(
  o: OrderRow,
  currency: string,
  actionBase: string,
  station: "cocina_oculta" | "cocina_local",
): string {
  const items = parseItems(o.items_json);
  const meta = statusMeta(o.status);
  const shortId = o.id.slice(0, 8).toUpperCase();
  const timeStr = new Date(o.created_at).toLocaleTimeString("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const minsAgo = Math.max(0, Math.floor((Date.now() - o.created_at) / 60_000));

  const locationBadge =
    station === "cocina_oculta"
      ? `<span class="px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-300 text-[10px] font-bold uppercase">🛵 Domicilio</span>`
      : o.delivery_type === "mesa"
        ? `<span class="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">🍽️ ${escapeHtml(o.table_name || "En Mesa")}${o.source === "qr_mesa" ? " · QR" : ""}</span>`
        : `<span class="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/40 text-blue-300 text-[10px] font-bold uppercase">🛍️ Para Recoger${o.source === "qr_mesa" ? " · QR" : ""}</span>`;

  const itemsHtml = items
    .map(
      (i) => `<li class="flex items-start justify-between gap-2 text-xs py-1 border-b border-stone-800/60 last:border-0">
        <div>
          <span class="font-bold text-stone-100">${i.quantity}x</span>
          <span class="text-stone-200">${escapeHtml(i.name)}</span>
          ${i.notes ? `<div class="text-[11px] text-amber-300">Nota: ${escapeHtml(i.notes)}</div>` : ""}
        </div>
        <span class="font-mono text-stone-400 shrink-0">$${Number(i.subtotal || 0).toLocaleString("es-CO")}</span>
      </li>`,
    )
    .join("");

  const statusBtn = (nextStatus: string, label: string, cls: string) =>
    `<button type="button" onclick="updateOrderStatus('${escapeHtml(o.id)}','${nextStatus}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${cls}">${label}</button>`;

  return `<div class="kds-order-card bg-stone-900 border ${meta.cardBorder} rounded-2xl p-4 flex flex-col justify-between gap-3" data-status="${escapeHtml(o.status)}" data-id="${escapeHtml(o.id)}">
    <div class="space-y-2.5">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-mono font-bold text-sm text-stone-100">#${escapeHtml(shortId)}</span>
            ${locationBadge}
          </div>
          <div class="text-xs font-semibold text-stone-200 mt-1">${escapeHtml(o.customer_name || "Cliente")} ${o.customer_phone ? `<span class="text-stone-400 font-normal">· ${escapeHtml(o.customer_phone)}</span>` : ""}</div>
          <div class="text-[11px] text-stone-500">${escapeHtml(timeStr)} · hace ${minsAgo} min</div>
        </div>
        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeCls} shrink-0">${escapeHtml(meta.label)}</span>
      </div>

      ${o.address ? `<div class="p-2 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-300"><strong class="text-orange-300">Dirección:</strong> ${escapeHtml(o.address)}</div>` : ""}
      ${o.notes ? `<div class="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200"><strong>Notas:</strong> ${escapeHtml(o.notes)}</div>` : ""}

      <ul class="bg-stone-950/60 rounded-xl px-3 py-2 border border-stone-800">
        ${itemsHtml}
      </ul>
    </div>

    <div class="pt-2 border-t border-stone-800 space-y-2">
      <div class="flex items-center justify-between text-xs">
        <span class="text-stone-400">Total</span>
        <span class="font-mono font-bold text-emerald-400 text-sm">$${o.total.toLocaleString("es-CO")} ${escapeHtml(currency)}</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${o.status === "nuevo" || o.status === "pendiente" ? statusBtn("preparando", "Preparar", "bg-indigo-600 hover:bg-indigo-500 text-white flex-1") : ""}
        ${o.status === "preparando" || o.status === "en_preparacion" || o.status === "nuevo" ? statusBtn("listo", "Listo", "bg-emerald-600 hover:bg-emerald-500 text-white flex-1") : ""}
        ${o.status !== "entregado" && o.status !== "cancelado" ? statusBtn("entregado", station === "cocina_oculta" ? "Despachado" : "Entregado", "bg-stone-700 hover:bg-stone-600 text-stone-100 flex-1") : ""}
        ${o.status !== "cancelado" && o.status !== "entregado" ? statusBtn("cancelado", "Cancelar", "bg-rose-900/50 hover:bg-rose-800/70 text-rose-200") : ""}
      </div>
    </div>
  </div>`;
}

function kdsSharedScripts(opts: {
  feedUrl: string;
  statusActionPrefix: string;
  initialCount: number;
  initialIds: string[];
  updateTableCounts?: boolean;
}): string {
  return `<script>
    (function () {
      let knownIds = new Set(${safeJsonForScript(opts.initialIds)});
      let muted = false;
      let statusFilter = "activos";

      const muteBtn = document.getElementById("kds-mute-btn");
      if (muteBtn) {
        muteBtn.addEventListener("click", () => {
          muted = !muted;
          muteBtn.textContent = muted ? "🔇 Sonido silenciado" : "🔔 Sonido activo";
        });
      }

      function playChime() {
        if (muted) return;
        try {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx) return;
          const ctx = new Ctx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.setValueAtTime(1174, ctx.currentTime + 0.12);
          gain.gain.setValueAtTime(0.15, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.35);
        } catch {}
      }

      window.filterKdsOrders = function (mode) {
        statusFilter = mode;
        document.querySelectorAll(".kds-filter-btn").forEach((b) => {
          const active = b.getAttribute("data-kds-filter") === mode;
          b.className = "kds-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer " +
            (active ? "bg-orange-500 text-stone-950" : "bg-stone-900 border border-stone-800 text-stone-300");
        });
        document.querySelectorAll(".kds-order-card").forEach((card) => {
          const st = card.getAttribute("data-status") || "";
          const show =
            mode === "all" ||
            (mode === "activos" && st !== "entregado" && st !== "cancelado") ||
            st === mode;
          card.style.display = show ? "" : "none";
        });
      };

      window.updateOrderStatus = async function (orderId, nextStatus) {
        await fetch(${JSON.stringify(opts.statusActionPrefix)} + encodeURIComponent(orderId) + "/status", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "status=" + encodeURIComponent(nextStatus),
        });
        window.location.reload();
      };

      ${
        opts.updateTableCounts
          ? `function applyTableCounts(counts) {
        const threshold = ${TABLE_BUSY_ORDERS_THRESHOLD};
        document.querySelectorAll("[data-table-card]").forEach((card) => {
          const id = card.getAttribute("data-table-card") || "";
          const n = Number(counts[id] || 0);
          const busy = n >= threshold;
          const badge = card.querySelector("[data-table-count]");
          if (badge) {
            badge.textContent = n === 0
              ? "Sin pedidos activos"
              : n === 1
                ? "1 pedido activo"
                : (busy ? "⚠️ " : "") + n + " pedidos activos";
            badge.className = "mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border " +
              (busy
                ? "bg-rose-500/20 text-rose-300 border-rose-500/50"
                : n > 0
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                  : "bg-stone-800 text-stone-400 border-stone-700");
          }
          card.classList.toggle("border-rose-500/50", busy);
          card.classList.toggle("border-stone-800", !busy);
        });
      }`
          : ""
      }

      async function pollFeed() {
        try {
          const res = await fetch(${JSON.stringify(opts.feedUrl)});
          if (!res.ok) return;
          const data = await res.json();
          if (!data) return;
          ${
            opts.updateTableCounts
              ? `if (data.tableCounts) applyTableCounts(data.tableCounts);`
              : ""
          }
          if (!Array.isArray(data.orderIds)) return;
          const hasNew = data.orderIds.some((id) => !knownIds.has(id));
          if (hasNew) {
            playChime();
            setTimeout(() => window.location.reload(), 650);
          }
        } catch {}
      }

      window.filterKdsOrders(statusFilter);
      setInterval(pollFeed, 10000);
    })();
  </script>`;
}

export function renderDarkKitchenPage(opts: {
  restaurantName: string;
  currency: string;
  orders: OrderRow[];
}): string {
  const activeCount = opts.orders.filter((o) => o.status !== "entregado" && o.status !== "cancelado").length;
  const cardsHtml =
    opts.orders.length === 0
      ? `<div class="col-span-full bg-stone-900 border border-stone-800 rounded-2xl p-10 text-center text-stone-400 text-sm">
          Sin pedidos a domicilio registrados para Cocina Oculta.
        </div>`
      : opts.orders.map((o) => renderOrderCard(o, opts.currency, "/cocina/oculta", "cocina_oculta")).join("");

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Cocina Oculta · ${escapeHtml(opts.restaurantName)}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen">
  <header class="sticky top-0 z-30 bg-stone-900/95 backdrop-blur border-b border-orange-500/30 px-4 md:px-6 py-3.5">
    <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-lg">🔥</div>
        <div>
          <div class="text-[10px] font-mono uppercase tracking-widest text-orange-400">${escapeHtml(opts.restaurantName)} · KDS</div>
          <h1 class="text-lg font-bold text-stone-100 flex items-center gap-2 flex-wrap">
            <span>Cocina Oculta · Solo Domicilios</span>
            <span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none bg-[#00d9ff]/20 text-[#5ceeff] border border-[#00d9ff]/40">Plus</span>
            <span class="text-xs font-mono text-amber-300">(${activeCount} activos)</span>
          </h1>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" id="kds-mute-btn" class="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-200 cursor-pointer">🔔 Sonido activo</button>
        <a href="/cocina/oculta/logout" class="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300">Salir</a>
      </div>
    </div>
  </header>

  <main class="max-w-7xl mx-auto px-4 md:px-6 py-5 space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap gap-2">
        <button type="button" data-kds-filter="activos" onclick="filterKdsOrders('activos')" class="kds-filter-btn">Activos</button>
        <button type="button" data-kds-filter="nuevo" onclick="filterKdsOrders('nuevo')" class="kds-filter-btn">Nuevos</button>
        <button type="button" data-kds-filter="preparando" onclick="filterKdsOrders('preparando')" class="kds-filter-btn">Preparando</button>
        <button type="button" data-kds-filter="listo" onclick="filterKdsOrders('listo')" class="kds-filter-btn">Listos</button>
        <button type="button" data-kds-filter="all" onclick="filterKdsOrders('all')" class="kds-filter-btn">Todos</button>
      </div>
      <span class="text-[11px] text-stone-500">Actualización automática cada 10s · Los pedidos del local físico NO aparecen aquí</span>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      ${cardsHtml}
    </div>
  </main>

  ${kdsSharedScripts({
    feedUrl: "/cocina/oculta/feed",
    statusActionPrefix: "/cocina/oculta/orders/",
    initialCount: opts.orders.length,
    initialIds: opts.orders.map((o) => o.id),
  })}
</body>
</html>`;
}

export function renderLocalKitchenPage(opts: {
  restaurantName: string;
  currency: string;
  orders: OrderRow[];
  tables: RestaurantTableRow[];
  reservations: ReservationRow[];
}): string {
  const activeCount = opts.orders.filter((o) => o.status !== "entregado" && o.status !== "cancelado").length;
  const orderCardsHtml =
    opts.orders.length === 0
      ? `<div class="col-span-full bg-stone-900 border border-stone-800 rounded-2xl p-10 text-center text-stone-400 text-sm">
          Sin pedidos en mesa o para recoger en Cocina del Local.
        </div>`
      : opts.orders.map((o) => renderOrderCard(o, opts.currency, "/cocina/local", "cocina_local")).join("");

  const tableCounts = activeOrdersByTable(opts.orders);

  const tablesHtml =
    opts.tables.length === 0
      ? `<div class="col-span-full bg-stone-900 border border-stone-800 rounded-2xl p-8 text-center text-stone-400 text-sm">
          No hay mesas creadas aún. Agrégalas en /admin/tables.
        </div>`
      : opts.tables
          .map((t) => {
            const isAvail = t.status === "disponible";
            const activeForTable = tableCounts[t.id] ?? 0;
            const busy = activeForTable >= TABLE_BUSY_ORDERS_THRESHOLD;
            const countLabel =
              activeForTable === 0
                ? "Sin pedidos activos"
                : activeForTable === 1
                  ? "1 pedido activo"
                  : `${busy ? "⚠️ " : ""}${activeForTable} pedidos activos`;
            const countCls = busy
              ? "bg-rose-500/20 text-rose-300 border-rose-500/50"
              : activeForTable > 0
                ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                : "bg-stone-800 text-stone-400 border-stone-700";
            const badge =
              t.status === "disponible"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                : t.status === "ocupada"
                  ? "bg-rose-500/15 text-rose-300 border-rose-500/40"
                  : t.status === "reservada"
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                    : "bg-stone-800 text-stone-400 border-stone-700";

            return `<div data-table-card="${escapeHtml(t.id)}" class="bg-stone-900 border ${busy ? "border-rose-500/50" : "border-stone-800"} rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <h3 class="font-bold text-base text-stone-100">${escapeHtml(t.name)}</h3>
                  <div class="text-xs text-stone-400">${escapeHtml(t.zone)} · ${t.capacity} personas</div>
                  <div class="text-[10px] font-mono text-stone-500">ID: ${escapeHtml(t.id)}</div>
                  <span data-table-count class="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${countCls}">${escapeHtml(countLabel)}</span>
                </div>
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge}">${escapeHtml(t.status)}</span>
              </div>
              <div class="flex items-center gap-2 pt-2 border-t border-stone-800">
                <form method="POST" action="/cocina/local/tables/${encodeURIComponent(t.id)}/toggle" class="flex-1">
                  <button class="w-full py-2 px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                    isAvail
                      ? "bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-200"
                      : "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200"
                  }">
                    ${isAvail ? "Ocupar" : "Liberar"}
                  </button>
                </form>
                <a href="/mesa/${encodeURIComponent(t.id)}" target="_blank" class="py-2 px-3 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/40 text-orange-300 text-xs font-bold">+ Comanda Mesa</a>
              </div>
            </div>`;
          })
          .join("");

  const reservationsHtml =
    opts.reservations.length === 0
      ? `<tr><td colspan="5" class="py-8 text-center text-stone-400 text-sm">No hay reservas registradas.</td></tr>`
      : opts.reservations
          .map(
            (r) => `<tr class="border-b border-stone-800 text-xs">
              <td class="py-3 px-3">
                <div class="font-bold text-stone-100">${escapeHtml(r.name)}</div>
                <div class="text-stone-400">${escapeHtml(r.phone || "")}</div>
              </td>
              <td class="py-3 px-3 font-mono text-stone-200">${escapeHtml(r.date)} · ${escapeHtml(r.time)}</td>
              <td class="py-3 px-3 text-stone-300">${escapeHtml(r.table_name || "Por asignar")} · ${r.party_size} pers.</td>
              <td class="py-3 px-3 font-semibold text-amber-300">${escapeHtml(r.status)}</td>
              <td class="py-3 px-3">
                <form method="POST" action="/cocina/local/reservations/${encodeURIComponent(r.id)}/status" class="flex flex-wrap gap-1.5">
                  <button name="status" value="confirmada" class="px-2 py-1 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 cursor-pointer">Confirmar</button>
                  <button name="status" value="completada" class="px-2 py-1 rounded bg-blue-600/20 border border-blue-500/40 text-blue-300 cursor-pointer">Completada</button>
                  <button name="status" value="cancelada" class="px-2 py-1 rounded bg-rose-600/20 border border-rose-500/40 text-rose-300 cursor-pointer">Cancelar</button>
                </form>
              </td>
            </tr>`,
          )
          .join("");

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Cocina Local · ${escapeHtml(opts.restaurantName)}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen">
  <header class="sticky top-0 z-30 bg-stone-900/95 backdrop-blur border-b border-emerald-500/30 px-4 md:px-6 py-3.5">
    <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-lg">🍽️</div>
        <div>
          <div class="text-[10px] font-mono uppercase tracking-widest text-emerald-400">${escapeHtml(opts.restaurantName)} · LOCAL FÍSICO</div>
          <h1 class="text-lg font-bold text-stone-100 flex items-center gap-2 flex-wrap">
            <span>Cocina del Local · Mesas &amp; Recoger</span>
            <span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none bg-[#00d9ff]/20 text-[#5ceeff] border border-[#00d9ff]/40">Plus</span>
            <span class="text-xs font-mono text-emerald-300">(${activeCount} activos)</span>
          </h1>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" id="kds-mute-btn" class="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-200 cursor-pointer">🔔 Sonido activo</button>
        <a href="/cocina/local/logout" class="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300">Salir</a>
      </div>
    </div>
  </header>

  <main class="max-w-7xl mx-auto px-4 md:px-6 py-5 space-y-5">
    <!-- 3 Tabs -->
    <div class="grid grid-cols-3 gap-2">
      <button type="button" onclick="switchLocalTab('pedidos')" data-local-tab="pedidos" class="local-tab-btn py-2.5 px-3 rounded-xl text-xs font-bold bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 cursor-pointer">Pedidos Local (${opts.orders.length})</button>
      <button type="button" onclick="switchLocalTab('mesas')" data-local-tab="mesas" class="local-tab-btn py-2.5 px-3 rounded-xl text-xs font-bold bg-stone-900 border border-stone-800 text-stone-300 cursor-pointer">Mesas del Salón (${opts.tables.length})</button>
      <button type="button" onclick="switchLocalTab('reservas')" data-local-tab="reservas" class="local-tab-btn py-2.5 px-3 rounded-xl text-xs font-bold bg-stone-900 border border-stone-800 text-stone-300 cursor-pointer">Reservas del Local (${opts.reservations.length})</button>
    </div>

    <section data-local-panel="pedidos" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap gap-2">
          <button type="button" data-kds-filter="activos" onclick="filterKdsOrders('activos')" class="kds-filter-btn">Activos</button>
          <button type="button" data-kds-filter="nuevo" onclick="filterKdsOrders('nuevo')" class="kds-filter-btn">Nuevos</button>
          <button type="button" data-kds-filter="preparando" onclick="filterKdsOrders('preparando')" class="kds-filter-btn">Preparando</button>
          <button type="button" data-kds-filter="listo" onclick="filterKdsOrders('listo')" class="kds-filter-btn">Listos</button>
          <button type="button" data-kds-filter="all" onclick="filterKdsOrders('all')" class="kds-filter-btn">Todos</button>
        </div>
        <span class="text-[11px] text-stone-500">Los domicilios de Cocina Oculta NO aparecen aquí</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        ${orderCardsHtml}
      </div>
    </section>

    <section data-local-panel="mesas" class="hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      ${tablesHtml}
    </section>

    <section data-local-panel="reservas" class="hidden bg-stone-900 border border-stone-800 rounded-2xl overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-stone-800 text-[10px] uppercase tracking-wider text-stone-400">
            <th class="py-3 px-3">Cliente</th>
            <th class="py-3 px-3">Fecha y Hora</th>
            <th class="py-3 px-3">Mesa / Cupo</th>
            <th class="py-3 px-3">Estado</th>
            <th class="py-3 px-3">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${reservationsHtml}
        </tbody>
      </table>
    </section>
  </main>

  <script>
    window.switchLocalTab = function (tab) {
      document.querySelectorAll("[data-local-panel]").forEach((p) => {
        p.classList.toggle("hidden", p.getAttribute("data-local-panel") !== tab);
      });
      document.querySelectorAll(".local-tab-btn").forEach((b) => {
        const active = b.getAttribute("data-local-tab") === tab;
        b.className = "local-tab-btn py-2.5 px-3 rounded-xl text-xs font-bold border cursor-pointer " +
          (active
            ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
            : "bg-stone-900 border-stone-800 text-stone-300");
      });
    };
  </script>

  ${kdsSharedScripts({
    feedUrl: "/cocina/local/feed",
    statusActionPrefix: "/cocina/local/orders/",
    initialCount: opts.orders.length,
    initialIds: opts.orders.map((o) => o.id),
    updateTableCounts: true,
  })}
</body>
</html>`;
}
