import { escapeHtml } from "../../public/privacy";
import type { ReservationRow } from "../../db/reservations";

const STATUSES = ["pendiente", "confirmada", "completada", "cancelada"];

export function renderReservationsView(rows: ReservationRow[], filter: string): string {
  const rowsHtml = rows
    .map(
      (r) => `<tr class="border-b border-stone-800 text-sm">
        <td class="py-3 px-3 font-medium text-stone-100">${escapeHtml(r.name)}<div class="text-xs text-stone-400">${escapeHtml(r.phone || "")}</div></td>
        <td class="py-3 px-3 font-mono text-xs">${escapeHtml(r.date)} · ${escapeHtml(r.time)}</td>
        <td class="py-3 px-3 text-xs text-stone-200">${escapeHtml(r.table_name || "Sin asignar")}</td>
        <td class="py-3 px-3">${r.party_size} pers.</td>
        <td class="py-3 px-3 text-xs text-stone-400">${escapeHtml(r.notes || "")}</td>
        <td class="py-3 px-3">
          <form method="POST" action="/admin/reservations/${encodeURIComponent(r.id)}/status" class="flex items-center gap-1.5">
            <select name="status" class="bg-stone-950 border border-stone-700 rounded px-2 py-1 text-xs">
              ${STATUSES.map((s) => `<option value="${s}" ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
            <button class="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-xs">Actualizar</button>
          </form>
        </td>
      </tr>`,
    )
    .join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div class="flex items-center gap-2 flex-wrap">
        <h1 class="text-2xl font-bold">Reservas de Mesa</h1>
        <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider leading-none bg-orange-500/20 text-orange-300 border border-orange-500/40">Pro</span>
      </div>
      <div class="flex flex-wrap gap-1.5 text-xs">
        <a href="/admin/tables" class="px-2.5 py-1 rounded-lg border bg-stone-800 border-stone-700 text-stone-200 hover:bg-stone-700 mr-1">Configurar Mesas</a>
        ${["all", ...STATUSES]
          .map(
            (st) => `<a href="/admin/reservations?status=${st}" class="px-2.5 py-1 rounded-lg border ${filter === st ? "bg-orange-600 border-orange-500 text-white" : "bg-stone-900 border-stone-800 text-stone-300"}">${st === "all" ? "Todas" : st}</a>`,
          )
          .join("")}
      </div>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-stone-800 text-xs uppercase text-stone-400">
            <th class="py-3 px-3">Cliente</th>
            <th class="py-3 px-3">Fecha y Hora</th>
            <th class="py-3 px-3">Mesa</th>
            <th class="py-3 px-3">Comensales</th>
            <th class="py-3 px-3">Notas</th>
            <th class="py-3 px-3">Estado</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="6" class="py-8 text-center text-stone-400 text-sm">No hay reservas registradas.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}
