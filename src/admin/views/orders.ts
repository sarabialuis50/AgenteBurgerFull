import { escapeHtml } from "../../public/privacy";
import type { OrderItemStored, OrderRow } from "../../db/orders";

const ORDER_STATUSES = ["nuevo", "preparando", "listo", "entregado", "cancelado"];

export function renderOrdersView(rows: OrderRow[], filter: string, currency: string): string {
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

      return `<tr class="border-b border-stone-800 text-sm">
        <td class="py-3 px-3">
          <div class="font-medium text-stone-100">${escapeHtml(o.customer_name || "Cliente")}</div>
          <div class="text-xs text-stone-400">${escapeHtml(o.customer_phone || "")} · ${new Date(o.created_at).toLocaleString("es-CO")}</div>
        </td>
        <td class="py-3 px-3 text-xs text-stone-200 max-w-sm">${escapeHtml(itemsText)}</td>
        <td class="py-3 px-3 text-xs">
          <span class="px-2 py-0.5 rounded bg-stone-800 uppercase">${escapeHtml(o.delivery_type)}</span>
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

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      <h1 class="text-2xl font-bold">Pedidos</h1>
      <div class="flex gap-1.5 text-xs">
        ${["all", ...ORDER_STATUSES]
          .map(
            (st) => `<a href="/admin/orders?status=${st}" class="px-2.5 py-1 rounded-lg border ${filter === st ? "bg-orange-600 border-orange-500 text-white" : "bg-stone-900 border-stone-800 text-stone-300"}">${st === "all" ? "Todos" : st}</a>`,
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
            <th class="py-3 px-3">Entrega</th>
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
