import { escapeHtml } from "../../public/privacy";
import { PLAN_LABELS, planFeature, type PlanId } from "../../plans";

/**
 * Contenido de una sección bloqueada por el plan.
 * Muestra una maqueta BORROSA con datos de ejemplo (nunca datos reales) y una
 * tarjeta con el plan requerido. El bloqueo real lo hace el middleware de rutas:
 * esta vista es solo la comunicación comercial.
 */
export function renderPlanLockedBody(section: string, plan: PlanId): string {
  const feature = planFeature(section);
  const title = feature?.title ?? "Función no incluida";
  const required = feature?.required ?? "pro";
  const requiredLabel = PLAN_LABELS[required];
  const description =
    feature?.description ?? "Esta función no está incluida en el plan actual del restaurante.";
  const bullets = feature?.bullets ?? [];
  const isPlus = required === "plus";

  const badgeCls = isPlus
    ? "bg-[#00d9ff]/20 text-[#5ceeff] border-[#00d9ff]/40"
    : "bg-orange-500/20 text-orange-300 border-orange-500/40";
  const accentCls = isPlus
    ? "from-[#00d9ff]/15 via-stone-900 to-stone-900"
    : "from-orange-500/15 via-stone-900 to-stone-900";

  return `
    <div class="relative overflow-hidden rounded-2xl">
      <div class="pointer-events-none select-none blur-[7px] opacity-30 space-y-5" aria-hidden="true">
        <div class="flex items-center justify-between gap-3">
          <div class="space-y-2">
            <div class="h-7 w-64 rounded-md bg-stone-600"></div>
            <div class="h-3 w-40 rounded bg-stone-700"></div>
          </div>
          <div class="h-10 w-40 rounded-lg bg-orange-500/70"></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          ${Array.from({ length: 8 })
            .map(
              () => `<div class="h-28 rounded-xl bg-stone-800 border border-stone-700 p-4 space-y-3">
                <div class="h-3 w-24 rounded bg-stone-600"></div>
                <div class="h-7 w-16 rounded bg-stone-500"></div>
                <div class="h-2.5 w-32 rounded bg-stone-700"></div>
              </div>`,
            )
            .join("")}
        </div>
        <div class="h-40 rounded-xl bg-stone-800 border border-stone-700"></div>
      </div>

      <div class="absolute inset-0 flex items-start justify-center px-3 pt-6 sm:pt-12">
        <div class="relative w-full max-w-md bg-gradient-to-b ${accentCls} border border-stone-700 rounded-2xl p-6 text-center space-y-3 shadow-2xl backdrop-blur-sm">
          <button type="button" title="Cerrar y volver" aria-label="Cerrar"
            onclick="if (history.length > 1) history.back(); else window.location.href='/admin/overview';"
            class="absolute top-3 right-3 inline-flex items-center justify-center w-8 h-8 rounded-lg bg-stone-950/80 border border-stone-700 text-stone-400 hover:text-stone-100 hover:border-stone-500 cursor-pointer transition">
            <span class="text-base leading-none">&times;</span>
          </button>
          <div class="mx-auto w-12 h-12 rounded-xl bg-stone-950 border border-stone-700 flex items-center justify-center">
            <i data-lucide="lock" class="w-5 h-5 text-orange-300"></i>
          </div>
          <span class="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${badgeCls}">
            Plan ${escapeHtml(requiredLabel)}
          </span>
          <h1 class="text-xl font-bold text-stone-100">${escapeHtml(title)}</h1>
          <p class="text-sm text-stone-400">${escapeHtml(description)}</p>
          ${
            bullets.length > 0
              ? `<ul class="text-left text-xs text-stone-300 space-y-1.5 mx-auto max-w-xs">
                  ${bullets
                    .map(
                      (b) =>
                        `<li class="flex items-start gap-2"><i data-lucide="check" class="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0"></i><span>${escapeHtml(b)}</span></li>`,
                    )
                    .join("")}
                </ul>`
              : ""
          }
          <p class="text-[11px] text-stone-500">
            Esta función no está disponible en el plan actual del restaurante. Si eres el administrador, solicita la activación del plan correspondiente.
          </p>
          <a href="/admin/overview" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-stone-950 border border-stone-700 hover:border-orange-500/60 text-xs font-semibold text-stone-200 transition">
            <i data-lucide="arrow-left" class="w-4 h-4"></i>
            <span>Volver al resumen</span>
          </a>
        </div>
      </div>
    </div>`;
}
