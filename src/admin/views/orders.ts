import { escapeHtml } from "../../public/privacy";
import type { OrderItemStored, OrderRow } from "../../db/orders";

const ORDER_STATUSES = ["nuevo", "preparando", "listo", "entregado", "cancelado"] as const;

const STATUS_STYLE: Record<
  string,
  {
    pillIdle: string;
    pillActive: string;
    selectCls: string;
    optionBg: string;
    bg: string;
    border: string;
    text: string;
  }
> = {
  nuevo: {
    pillIdle: "bg-orange-500/15 border-orange-500/45 text-orange-200 hover:bg-orange-500/30",
    pillActive: "bg-orange-500 border-orange-400 text-stone-950 font-semibold shadow-sm",
    selectCls: "bg-orange-500/20 border-orange-500/60 text-orange-200 hover:bg-orange-500/30 font-semibold",
    optionBg: "#431407",
    bg: "rgba(249, 115, 22, 0.22)",
    border: "rgba(249, 115, 22, 0.8)",
    text: "#fed7aa",
  },
  preparando: {
    pillIdle: "bg-indigo-500/15 border-indigo-500/45 text-indigo-200 hover:bg-indigo-500/30",
    pillActive: "bg-indigo-500 border-indigo-400 text-white font-semibold shadow-sm",
    selectCls: "bg-indigo-500/20 border-indigo-500/60 text-indigo-200 hover:bg-indigo-500/30 font-semibold",
    optionBg: "#1e1b4b",
    bg: "rgba(99, 102, 241, 0.24)",
    border: "rgba(129, 140, 248, 0.85)",
    text: "#c7d2fe",
  },
  listo: {
    pillIdle: "bg-emerald-500/15 border-emerald-500/45 text-emerald-200 hover:bg-emerald-500/30",
    pillActive: "bg-emerald-500 border-emerald-400 text-stone-950 font-semibold shadow-sm",
    selectCls: "bg-emerald-500/20 border-emerald-500/60 text-emerald-200 hover:bg-emerald-500/30 font-semibold",
    optionBg: "#022c22",
    bg: "rgba(16, 185, 129, 0.22)",
    border: "rgba(52, 211, 153, 0.85)",
    text: "#a7f3d0",
  },
  entregado: {
    pillIdle: "bg-sky-500/15 border-sky-500/45 text-sky-200 hover:bg-sky-500/30",
    pillActive: "bg-sky-500 border-sky-400 text-stone-950 font-semibold shadow-sm",
    selectCls: "bg-sky-500/20 border-sky-500/60 text-sky-200 hover:bg-sky-500/30 font-semibold",
    optionBg: "#082f49",
    bg: "rgba(14, 165, 233, 0.22)",
    border: "rgba(56, 189, 248, 0.85)",
    text: "#bae6fd",
  },
  cancelado: {
    pillIdle: "bg-rose-500/15 border-rose-500/45 text-rose-200 hover:bg-rose-500/30",
    pillActive: "bg-rose-600 border-rose-500 text-white font-semibold shadow-sm",
    selectCls: "bg-rose-500/20 border-rose-500/60 text-rose-200 hover:bg-rose-500/30 font-semibold",
    optionBg: "#4c0519",
    bg: "rgba(244, 63, 94, 0.22)",
    border: "rgba(251, 113, 133, 0.85)",
    text: "#fecdd3",
  },
};

export function renderOrdersView(
  rows: OrderRow[],
  filter: string,
  _currency: string,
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
        : `<span class="px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30 text-[10px] font-semibold">Domicilio</span>`;
      const deliveryBadge =
        o.delivery_type === "recoger"
          ? `<span class="px-2 py-0.5 rounded bg-stone-800 uppercase text-[10px]">recoger</span>`
          : "";
      const clientTitle = o.customer_phone
        ? `<span>${escapeHtml(o.customer_name || "Cliente")}</span> <a href="tel:${escapeHtml(o.customer_phone.replace(/[^\d+]/g, ""))}" class="text-orange-300 hover:underline" title="Llamar al cliente">${escapeHtml(o.customer_phone)}</a>`
        : escapeHtml(o.customer_name || "Cliente");

      const statusObj = STATUS_STYLE[o.status];
      const currentStyle =
        statusObj?.selectCls ??
        "bg-stone-950 border-stone-700 text-stone-200";
      const inlineSelectStyle = statusObj
        ? `background-color:${statusObj.bg};border-color:${statusObj.border};color:${statusObj.text};outline:none;`
        : "outline:none;";

      return `<tr class="border-b border-stone-800 text-sm">
        <td class="py-3 px-3">
          <div class="font-medium text-stone-100">${clientTitle}</div>
          <div class="text-xs text-stone-400">${new Date(o.created_at).toLocaleString("es-CO")}</div>
        </td>
        <td class="py-3 px-3 text-xs text-stone-200 max-w-sm">${escapeHtml(itemsText)}</td>
        <td class="py-3 px-3 text-xs">
          <div class="flex flex-wrap items-center gap-1">
            ${stationBadge}
            ${deliveryBadge}
          </div>
          ${o.address ? `<div class="text-stone-400 mt-1">${escapeHtml(o.address)}</div>` : ""}
        </td>
        <td class="py-3 px-3 font-mono text-sm whitespace-nowrap">
          $${o.total.toLocaleString("es-CO")}
          ${o.payment_method ? `<div class="text-[10px] font-sans text-stone-400 font-normal">Pago: ${escapeHtml(o.payment_method)}</div>` : ""}
        </td>
        <td class="py-3 px-3">
          <form method="POST" action="/admin/orders/${encodeURIComponent(o.id)}/status" class="flex items-center gap-5">
            <select name="status" style="${inlineSelectStyle}" class="order-status-select rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition focus:outline-none ${currentStyle}">
              ${ORDER_STATUSES.map((s) => {
                const bg = STATUS_STYLE[s]?.optionBg ?? "#0c0a09";
                return `<option value="${s}" style="background-color:${bg};color:#f5f5f4;" ${o.status === s ? "selected" : ""}>${s}</option>`;
              }).join("")}
            </select>
            <button class="px-3 py-1 rounded-lg bg-stone-800 border border-white/75 hover:bg-emerald-600/25 hover:border-emerald-500 hover:text-emerald-200 text-stone-100 text-xs font-semibold cursor-pointer transition">Guardar</button>
          </form>
        </td>
      </tr>`;
    })
    .join("");

  const kitchenTabs = [
    {
      id: "all",
      label: "Todos",
      activeCls: "bg-orange-600 border-orange-500 text-white font-semibold shadow-sm",
      idleCls: "bg-orange-500/10 border-orange-500/30 text-orange-200 hover:bg-orange-500/20",
    },
    {
      id: "cocina_oculta",
      label: "Domicilios",
      activeCls: "bg-orange-600 border-orange-500 text-white font-semibold shadow-sm",
      idleCls: "bg-orange-500/10 border-orange-500/30 text-orange-200 hover:bg-orange-500/20",
    },
    {
      id: "cocina_local",
      label: "Local",
      activeCls: "bg-emerald-600 border-emerald-500 text-white font-semibold shadow-sm",
      idleCls: "bg-emerald-500/10 border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/20",
    },
  ];

  const statusSelectStyles = JSON.stringify(
    Object.fromEntries(
      ORDER_STATUSES.map((s) => [
        s,
        {
          cls: STATUS_STYLE[s].selectCls,
          bg: STATUS_STYLE[s].bg,
          border: STATUS_STYLE[s].border,
          text: STATUS_STYLE[s].text,
        },
      ]),
    ),
  );

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div class="flex items-center gap-3 flex-wrap">
        <h1 class="text-2xl font-bold">Pedidos</h1>
        <div class="flex gap-1.5 text-xs">
          ${kitchenTabs
            .map(
              (k) => `<a href="/admin/orders?status=${encodeURIComponent(filter)}&kitchen=${k.id}" class="px-2.5 py-1 rounded-lg border transition ${kitchenFilter === k.id ? k.activeCls : k.idleCls}">${k.label}</a>`,
            )
            .join("")}
        </div>
      </div>
      <div class="flex flex-wrap gap-1.5 text-xs">
        <a href="/admin/orders?status=all&kitchen=${encodeURIComponent(kitchenFilter)}" class="px-2.5 py-1 rounded-lg border transition ${
          filter === "all"
            ? "bg-orange-600 border-orange-500 text-white font-semibold shadow-sm"
            : "bg-orange-500/15 border-orange-500/40 text-orange-200 hover:bg-orange-500/30"
        }">Todos</a>
        ${ORDER_STATUSES.map((st) => {
          const style = STATUS_STYLE[st];
          const cls = filter === st ? style.pillActive : style.pillIdle;
          return `<a href="/admin/orders?status=${st}&kitchen=${encodeURIComponent(kitchenFilter)}" class="px-2.5 py-1 rounded-lg border transition ${cls}">${st}</a>`;
        }).join("")}
      </div>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-stone-800 text-xs uppercase text-stone-400">
            <th class="py-3 px-3">Cliente</th>
            <th class="py-3 px-3">Productos</th>
            <th class="py-3 px-3">Modalidad / Entrega</th>
            <th class="py-3 px-3">Total</th>
            <th class="py-3 px-3">Estado</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="5" class="py-8 text-center text-stone-400 text-sm">No hay pedidos registrados.</td></tr>'}
        </tbody>
      </table>
    </div>

    <script>
      (function () {
        var STATUS_MAP = ${statusSelectStyles};
        var BASE_CLS = "order-status-select rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition focus:outline-none ";
        document.addEventListener("change", function (e) {
          var sel = e.target;
          if (!sel || !sel.classList || !sel.classList.contains("order-status-select")) return;
          var info = STATUS_MAP[sel.value];
          sel.className = BASE_CLS + (info ? info.cls : "bg-stone-950 border-stone-700 text-stone-200");
          if (info) {
            sel.style.backgroundColor = info.bg;
            sel.style.borderColor = info.border;
            sel.style.color = info.text;
          }
          sel.style.outline = "none";
        });
      })();
    </script>
  `;
}
