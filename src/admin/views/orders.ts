import { escapeHtml } from "../../public/privacy";
import type { OrderItemStored, OrderRow } from "../../db/orders";

const ORDER_STATUSES = ["nuevo", "preparando", "listo", "entregado", "cancelado"];

export function renderOrdersView(
  rows: OrderRow[],
  filter: string,
  currency: string,
  kitchenFilter = "all",
): string {
  const rowsHtml = rows
    .map((o) => {
      let items: OrderItemStored[] = [];
      try {
        items = JSON.parse(o.items_json);
      } catch {
        items = [];
      }
      const itemsText = items
        .map((i) => `${i.quantity}x ${i.name}${i.notes ? ` (${i.notes})` : ""}`)
        .join(" · ");

      const isLocal = o.kitchen_station === "cocina_local";
      const stationBadge = isLocal
        ? `<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">Local${o.table_name ? ` · ${escapeHtml(o.table_name)}` : ""}</span>`
        : `<span class="px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30 text-[10px] font-semibold">Cocina Oculta</span>`;
      const sourceBadge =
        o.source === "qr_mesa"
          ? `<span class="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[10px] font-semibold">QR Mesa</span>`
          : `<span class="px-1.5 py-0.5 rounded bg-stone-800 text-stone-300 text-[10px]">Bot</span>`;

      return `<tr class="border-b border-stone-800 text-sm">
        <td class="py-3 px-3">
          <div class="font-medium text-stone-100">${escapeHtml(o.customer_name || "Cliente")}</div>
          <div class="text-xs text-stone-400">${escapeHtml(o.customer_phone || "")} · ${new Date(o.created_at).toLocaleString("es-CO")}</div>
        </td>
        <td class="py-3 px-3 text-xs text-stone-200 max-w-sm">${escapeHtml(itemsText)}</td>
        <td class="py-3 px-3 text-xs">
          <div class="flex flex-wrap items-center gap-1 mb-1">
            ${stationBadge}
            ${sourceBadge}
          </div>
          <span class="px-2 py-0.5 rounded bg-stone-800 uppercase text-[10px]">${escapeHtml(o.delivery_type)}</span>
          ${o.address ? `<div class="text-stone-400 mt-1">${escapeHtml(o.address)}</div>` : ""}
        </td>
        <td class="py-3 px-3 font-mono text-sm whitespace-nowrap">$${o.total.toLocaleString("es-CO")} ${escapeHtml(currency)}</td>
        <td class="py-3 px-3">
          <form method="POST" action="/admin/orders/${encodeURIComponent(o.id)}/status" class="flex items-center gap-1.5">
            <select name="status" class="bg-stone-950 border border-stone-700 rounded px-2 py-1 text-xs">
              ${ORDER_STATUSES.map((s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
            <button class="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-xs">Guardar</button>
          </form>
        </td>
      </tr>`;
    })
    .join("");

  const kitchenTabs = [
    { id: "all", label: "Todas las sedes" },
    { id: "cocina_oculta", label: "Cocina Oculta" },
    { id: "cocina_local", label: "Cocina Local" },
  ];

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div class="flex items-center gap-3 flex-wrap">
        <h1 class="text-2xl font-bold">Pedidos</h1>
        <div class="flex gap-1.5 text-xs">
          ${kitchenTabs
            .map(
              (k) => `<a href="/admin/orders?status=${encodeURIComponent(filter)}&kitchen=${k.id}" class="px-2.5 py-1 rounded-lg border ${kitchenFilter === k.id ? "bg-emerald-600/25 border-emerald-500 text-emerald-200 font-semibold" : "bg-stone-900 border-stone-800 text-stone-300"}">${k.label}</a>`,
            )
            .join("")}
        </div>
      </div>
      <div class="flex flex-wrap gap-1.5 text-xs">
        ${["all", ...ORDER_STATUSES]
          .map(
            (st) => `<a href="/admin/orders?status=${st}&kitchen=${encodeURIComponent(kitchenFilter)}" class="px-2.5 py-1 rounded-lg border ${filter === st ? "bg-orange-600 border-orange-500 text-white" : "bg-stone-900 border-stone-800 text-stone-300"}">${st === "all" ? "Todos" : st}</a>`,
          )
          .join("")}
      </div>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-stone-800 text-xs uppercase text-stone-400">
            <th class="py-3 px-3">Cliente</th>
            <th class="py-3 px-3">Productos</th>
            <th class="py-3 px-3">Sede / Entrega</th>
            <th class="py-3 px-3">Total</th>
            <th class="py-3 px-3">Estado</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="5" class="py-8 text-center text-stone-400 text-sm">No hay pedidos registrados.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}
