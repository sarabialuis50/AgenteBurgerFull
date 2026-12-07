import { escapeHtml } from "../../public/privacy";

export interface MetricsData {
  byChannel: { channel: string; conversations: number; messages: number }[];
  topKeywords: { keyword: string; hits: number }[];
  sentiment: { positive: number; neutral: number; negativeOrHandoff: number };
}

export function renderMetricsView(data: MetricsData): string {
  const channelRows = data.byChannel
    .map(
      (c) => `<tr class="border-b border-stone-800 text-sm">
        <td class="py-2.5 px-3 uppercase font-medium">${escapeHtml(c.channel)}</td>
        <td class="py-2.5 px-3 font-mono">${c.conversations}</td>
        <td class="py-2.5 px-3 font-mono">${c.messages}</td>
      </tr>`,
    )
    .join("");

  const kwHtml =
    data.topKeywords.length === 0
      ? `<p class="text-sm text-stone-400">Sin temas registrados todavía.</p>`
      : data.topKeywords
          .map(
            (k) => `<div class="flex items-center justify-between py-2 border-b border-stone-800 last:border-0 text-sm">
              <span>${escapeHtml(k.keyword)}</span>
              <span class="font-mono text-orange-400">${k.hits}</span>
            </div>`,
          )
          .join("");

  return `
    <div class="mb-5">
      <h1 class="text-2xl font-bold">Métricas</h1>
      <p class="text-sm text-stone-400">Actividad por canal, temas frecuentes y señales de sentimiento.</p>
    </div>

    <div class="grid grid-cols-3 gap-4 mb-6">
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Señal positiva</div>
        <div class="text-2xl font-bold text-emerald-400 mt-1">${data.sentiment.positive}</div>
        <div class="text-xs text-stone-500 mt-1">Agradecimientos / reservas / pedidos</div>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Consultas neutras</div>
        <div class="text-2xl font-bold text-stone-200 mt-1">${data.sentiment.neutral}</div>
        <div class="text-xs text-stone-500 mt-1">Preguntas de menú y horarios</div>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Quejas / Handoffs</div>
        <div class="text-2xl font-bold text-amber-400 mt-1">${data.sentiment.negativeOrHandoff}</div>
        <div class="text-xs text-stone-500 mt-1">Tickets o reclamos detectados</div>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5">
        <h2 class="text-base font-semibold mb-3">Mensajes por canal</h2>
        <table class="w-full text-left">
          <thead>
            <tr class="border-b border-stone-800 text-xs uppercase text-stone-400">
              <th class="py-2 px-3">Canal</th>
              <th class="py-2 px-3">Chats</th>
              <th class="py-2 px-3">Mensajes</th>
            </tr>
          </thead>
          <tbody>
            ${channelRows || '<tr><td colspan="3" class="py-4 text-center text-stone-400 text-sm">Sin actividad</td></tr>'}
          </tbody>
        </table>
      </div>

      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5">
        <h2 class="text-base font-semibold mb-3">Temas frecuentes</h2>
        ${kwHtml}
      </div>
    </div>
  `;
}
