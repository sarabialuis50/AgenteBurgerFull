import { escapeHtml } from "./privacy";
import { PLAN_LABELS, type PlanId } from "../plans";

/**
 * Página pública para rutas que pertenecen a un plan superior
 * (carta QR por mesa, pantallas de cocina). No expone datos ni formularios.
 */
export function renderPublicLockedPage(opts: {
  restaurantName: string;
  title: string;
  message?: string;
  requiredPlan?: PlanId;
}): string {
  const required = opts.requiredPlan ?? "pro";
  const message =
    opts.message ??
    "Esta función no está disponible en el plan actual del restaurante. Si eres el administrador, solicita la activación del plan correspondiente.";

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(opts.title)} · ${escapeHtml(opts.restaurantName)}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
</head>
<body class="bg-[#f8f9fa] text-stone-900 min-h-screen flex items-center justify-center p-5">
  <div class="relative w-full max-w-md bg-white border border-stone-200 rounded-2xl p-7 text-center space-y-4 shadow-xl">
    <button type="button" title="Cerrar" aria-label="Cerrar"
      onclick="if (history.length > 1) history.back(); else window.location.href='/admin/overview';"
      class="absolute top-3 right-3 inline-flex items-center justify-center w-8 h-8 rounded-lg bg-stone-100 border border-stone-300 text-stone-600 hover:text-stone-900 hover:border-stone-400 cursor-pointer transition">
      <span class="text-base leading-none">&times;</span>
    </button>
    <div class="mx-auto w-14 h-14 rounded-2xl bg-stone-100 border border-stone-200 flex items-center justify-center text-orange-700">
      <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
      </svg>
    </div>
    <span class="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border bg-orange-500/15 text-orange-700 border-orange-500/35">
      Plan ${escapeHtml(PLAN_LABELS[required])}
    </span>
    <h1 class="text-xl font-bold text-stone-900">${escapeHtml(opts.title)}</h1>
    <p class="text-sm text-stone-600">${escapeHtml(message)}</p>
    <p class="text-[11px] text-stone-500">${escapeHtml(opts.restaurantName)}</p>
  </div>
</body>
</html>`;
}
