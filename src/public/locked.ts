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
<body class="bg-stone-950 text-stone-100 min-h-screen flex items-center justify-center p-5">
  <div class="w-full max-w-md bg-stone-900 border border-stone-800 rounded-2xl p-7 text-center space-y-4 shadow-xl">
    <div class="mx-auto w-14 h-14 rounded-2xl bg-stone-950 border border-stone-700 flex items-center justify-center text-2xl">
      &#128274;
    </div>
    <span class="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border bg-orange-500/20 text-orange-300 border-orange-500/40">
      Plan ${escapeHtml(PLAN_LABELS[required])}
    </span>
    <h1 class="text-xl font-bold">${escapeHtml(opts.title)}</h1>
    <p class="text-sm text-stone-400">${escapeHtml(message)}</p>
    <p class="text-[11px] text-stone-600">${escapeHtml(opts.restaurantName)}</p>
  </div>
</body>
</html>`;
}
