import { escapeHtml } from "../../public/privacy";
import type { WhatsAppUsageStats } from "../../whatsappUsage";

export interface ModelCostRow {
  model: string;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
}

export function renderCostsView(opts: {
  totalUsd30d: number;
  totalUsdToday: number;
  byModel: ModelCostRow[];
  whatsapp: WhatsAppUsageStats;
}): string {
  const wa = opts.whatsapp;
  const combined30d = opts.totalUsd30d + wa.cost30dUsd;

  const rowsHtml = opts.byModel
    .map(
      (m) => `<tr class="border-b border-stone-800 text-sm">
        <td class="py-2.5 px-3 font-mono">${escapeHtml(m.model)}</td>
        <td class="py-2.5 px-3 font-mono">${m.turns}</td>
        <td class="py-2.5 px-3 font-mono">${m.inputTokens.toLocaleString("en-US")}</td>
        <td class="py-2.5 px-3 font-mono">${m.outputTokens.toLocaleString("en-US")}</td>
        <td class="py-2.5 px-3 font-mono text-orange-300">$${m.estimatedUsd.toFixed(5)}</td>
      </tr>`,
    )
    .join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div>
        <h1 class="text-2xl font-bold">Costos de IA y WhatsApp</h1>
        <p class="text-sm text-stone-400">Consumo de tokens por modelo y mensajes facturables de WhatsApp tras los ${wa.freeLimit.toLocaleString("es-CO")} gratis del mes.</p>
      </div>
      <div class="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-300">
        Total combinado (30d): <span class="text-orange-400 font-bold">$${combined30d.toFixed(4)} USD</span>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Gasto IA estimado hoy (24h)</div>
        <div class="text-2xl font-bold text-stone-100 mt-1">$${opts.totalUsdToday.toFixed(4)} USD</div>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Gasto IA estimado últimos 30 días</div>
        <div class="text-2xl font-bold text-orange-400 mt-1">$${opts.totalUsd30d.toFixed(4)} USD</div>
      </div>
    </div>

    <div class="mb-2 flex items-center justify-between">
      <h2 class="text-sm font-semibold text-stone-200">Mensajes de WhatsApp Cloud API</h2>
      <span class="text-xs text-stone-400">Tarifa tras cuota gratis: $${wa.unitCostUsd.toFixed(4)} USD / msg</span>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
      <div class="bg-stone-900 border ${wa.billableToday > 0 ? "border-amber-500/50" : "border-stone-800"} rounded-xl p-4">
        <div class="text-xs text-stone-400">Gasto WhatsApp estimado hoy (24h)</div>
        <div class="text-2xl font-bold ${wa.billableToday > 0 ? "text-amber-300" : "text-emerald-400"} mt-1">$${wa.todayCostUsd.toFixed(4)} USD</div>
        <div class="text-xs text-stone-500 mt-1">
          ${
            wa.billableToday > 0
              ? `${wa.billableToday.toLocaleString("es-CO")} msg facturables hoy (de ${wa.usedToday.toLocaleString("es-CO")} enviados)`
              : `${wa.usedToday.toLocaleString("es-CO")} msg hoy · Dentro de los ${wa.freeLimit.toLocaleString("es-CO")} gratis`
          }
        </div>
      </div>

      <div class="bg-stone-900 border ${wa.billable30d > 0 ? "border-amber-500/50" : "border-stone-800"} rounded-xl p-4">
        <div class="text-xs text-stone-400">Gasto WhatsApp estimado últimos 30 días</div>
        <div class="text-2xl font-bold ${wa.billable30d > 0 ? "text-orange-400" : "text-emerald-400"} mt-1">$${wa.cost30dUsd.toFixed(4)} USD</div>
        <div class="text-xs text-stone-500 mt-1">
          ${
            wa.billable30d > 0
              ? `${wa.billable30d.toLocaleString("es-CO")} facturables de ${wa.used30d.toLocaleString("es-CO")} msg · Mes: +${wa.overageMonth.toLocaleString("es-CO")} extras`
              : `${wa.used30d.toLocaleString("es-CO")} msg en 30d · Restan ${wa.freeRemaining.toLocaleString("es-CO")} gratis este mes`
          }
        </div>
      </div>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-stone-800 text-xs uppercase text-stone-400">
            <th class="py-3 px-3">Modelo</th>
            <th class="py-3 px-3">Respuestas</th>
            <th class="py-3 px-3">Tokens entrada</th>
            <th class="py-3 px-3">Tokens salida</th>
            <th class="py-3 px-3">Costo estimado</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="5" class="py-6 text-center text-stone-400 text-sm">Sin consumo registrado todavía.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}
