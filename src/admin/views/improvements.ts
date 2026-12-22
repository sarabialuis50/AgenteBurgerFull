import { escapeHtml } from "../../public/privacy";
import type { ImprovementRow } from "../../db/improvements";

function timeAgo(ts: number, now = Date.now()): string {
  const diffMin = Math.max(0, Math.floor((now - ts) / 60_000));
  if (diffMin < 1) return "ahora";
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `hace ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `hace ${diffD} d`;
}

export function renderImprovementsView(opts: {
  pending: ImprovementRow[];
  activeLessons: ImprovementRow[];
  history: ImprovementRow[];
  mode: "manual" | "copilot";
  banner?: string;
}): string {
  const isCopilot = opts.mode === "copilot";

  const pendingHtml =
    opts.pending.length === 0
      ? `<div class="bg-stone-900 border border-stone-800 rounded-xl p-6 text-center text-sm text-stone-400">
           No hay mejoras pendientes por revisar. Haz clic en <strong class="text-stone-200">Buscar mejoras ahora</strong> después de atender conversaciones para que el agente se autoevalúe.
         </div>`
      : opts.pending
          .map((item) => {
            const isLesson = item.kind === "leccion";
            const badge = isLesson
              ? `<span class="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30">Lección</span>`
              : `<span class="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">Conocimiento</span>`;

            const needsHumanTag =
              item.needs_human_input === 1
                ? `<span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">Requiere completar dato</span>`
                : "";

            const detailsHtml = isLesson
              ? `<p class="text-xs text-stone-300 mt-2 leading-relaxed">${escapeHtml(item.content)}</p>`
              : `<details class="mt-2.5 group">
                   <summary class="text-xs text-orange-400 hover:text-orange-300 cursor-pointer select-none font-medium">
                     Ver la entrada redactada (podrás editarla después en Conocimiento)
                   </summary>
                   <div class="mt-2 p-3 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 whitespace-pre-wrap leading-relaxed">${escapeHtml(item.content)}</div>
                 </details>`;

            return `<div class="bg-stone-900 border border-stone-800 rounded-xl p-4 space-y-2.5">
              <div class="flex items-center gap-2 flex-wrap">
                ${badge}
                ${needsHumanTag}
                <span class="text-xs text-stone-500 font-mono">${escapeHtml(timeAgo(item.created_at))}</span>
              </div>
              <div class="font-semibold text-sm text-stone-100">${escapeHtml(item.title)}</div>
              ${item.evidence ? `<div class="text-xs text-stone-400">Evidencia: ${escapeHtml(item.evidence)}</div>` : ""}
              ${detailsHtml}
              <div class="flex items-center gap-2 pt-1">
                <form method="POST" action="/admin/improvements/${encodeURIComponent(item.id)}/apply">
                  <button class="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer transition">Aplicar</button>
                </form>
                <form method="POST" action="/admin/improvements/${encodeURIComponent(item.id)}/dismiss">
                  <button class="px-3.5 py-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 cursor-pointer transition">Descartar</button>
                </form>
              </div>
            </div>`;
          })
          .join("");

  const activeLessonsHtml =
    opts.activeLessons.length === 0
      ? `<p class="text-xs text-stone-400">Aún no hay lecciones aplicadas. Cuando intervengas en chats o apliques una lección arriba, el bot la seguirá en cada respuesta.</p>`
      : opts.activeLessons
          .map(
            (l) => `<div class="flex items-start justify-between gap-3 py-2.5 border-b border-stone-800 last:border-0">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-stone-100">${escapeHtml(l.title)}</div>
                <div class="text-xs text-stone-400 mt-0.5">${escapeHtml(l.content)}</div>
              </div>
              <form method="POST" action="/admin/improvements/${encodeURIComponent(l.id)}/revert" class="shrink-0">
                <button class="text-[11px] px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 border border-stone-700 cursor-pointer">Revertir</button>
              </form>
            </div>`,
          )
          .join("");

  const historyHtml =
    opts.history.length === 0
      ? `<p class="text-xs text-stone-500">Sin movimientos registrados todavía.</p>`
      : opts.history
          .map((h) => {
            const statusPill =
              h.status === "applied"
                ? `<span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Aplicada (${escapeHtml(h.applied_by || "admin")})</span>`
                : h.status === "reverted"
                  ? `<span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">Revertida</span>`
                  : `<span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-800 text-stone-400 border border-stone-700">Descartada</span>`;

            return `<div class="flex items-center justify-between gap-3 py-2 border-b border-stone-800 last:border-0 text-xs">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  ${statusPill}
                  <span class="font-medium text-stone-200 truncate">${escapeHtml(h.title)}</span>
                </div>
              </div>
              ${
                h.status === "applied"
                  ? `<form method="POST" action="/admin/improvements/${encodeURIComponent(h.id)}/revert" class="shrink-0">
                       <button class="text-[11px] px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer">Revertir</button>
                     </form>`
                  : ""
              }
            </div>`;
          })
          .join("");

  return `
    ${
      opts.banner
        ? `<div class="mb-5 p-3 rounded-lg bg-emerald-950/60 border border-emerald-600/50 text-xs text-emerald-300 font-medium">${escapeHtml(opts.banner)}</div>`
        : ""
    }

    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div>
        <h1 class="text-2xl font-bold flex items-center gap-2">
          <i data-lucide="sparkles" class="w-5 h-5 text-orange-400"></i>
          <span>Mejoras sugeridas</span>
        </h1>
        <p class="text-sm text-stone-400 mt-1">Tu bot detecta qué le falta y te lo propone con evidencia. Todo se aplica sin tocar código y es reversible.</p>
      </div>
      <form method="POST" action="/admin/improvements/scan">
        <button class="px-4 py-2 rounded-lg bg-orange-600/15 hover:bg-orange-600 border border-orange-500/40 hover:border-orange-500 text-xs font-semibold text-orange-700 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition">
          <i data-lucide="wand-sparkles" class="w-3.5 h-3.5"></i>
          <span>Buscar mejoras ahora</span>
        </button>
      </form>
    </div>

    <div class="bg-stone-900 border ${isCopilot ? "border-emerald-500/40" : "border-stone-800"} rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
      <div class="flex-1 min-w-[260px]">
        <div class="flex items-center gap-2 mb-1">
          <span class="text-sm font-semibold text-stone-100">Modo nocturno</span>
          <span class="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${
            isCopilot
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
              : "bg-stone-800 text-stone-300 border-stone-700"
          }">${isCopilot ? "COPILOTO" : "MANUAL"}</span>
        </div>
        <p class="text-xs text-stone-400 leading-relaxed">
          En <strong class="text-stone-200">copiloto</strong>, cada noche (3:00 a. m. cron) el bot se auto-aplica solo lo SEGURO: entradas de conocimiento completas y lecciones de tus intervenciones (todo reversible desde aquí).
          Lo que necesita tu criterio — como huecos sin respuesta del dueño — se queda en la cola manual. Nunca toca tu código ni tu configuración base.
        </p>
      </div>
      <form method="POST" action="/admin/improvements/mode">
        <input type="hidden" name="mode" value="${isCopilot ? "manual" : "copilot"}" />
        <button class="px-4 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
          isCopilot
            ? "bg-stone-800 hover:bg-stone-700 text-stone-200 border-stone-700"
            : "bg-orange-600/15 hover:bg-orange-600 text-orange-700 hover:text-white border-orange-500/40 hover:border-orange-500"
        }">
          ${isCopilot ? "Volver a manual" : "Activar copiloto"}
        </button>
      </form>
    </div>

    <div class="space-y-4 mb-8">
      ${pendingHtml}
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 mb-6">
      <div class="flex items-center justify-between mb-2">
        <h2 class="text-sm font-semibold text-stone-100">Lecciones activas en el prompt <span class="font-mono text-stone-400">(${opts.activeLessons.length}/15)</span></h2>
      </div>
      <p class="text-xs text-stone-400 mb-3">Reglas aprendidas de tus intervenciones. El bot las sigue automáticamente en cada respuesta.</p>
      ${activeLessonsHtml}
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl p-5">
      <h2 class="text-sm font-semibold text-stone-100 mb-3">Historial</h2>
      ${historyHtml}
    </div>
  `;
}
