import { escapeHtml } from "../../public/privacy";
import type { RestaurantConfig } from "../../config";
import { CURATED_MODELS } from "../../llm/provider";

export function renderSettingsView(cfg: RestaurantConfig, saved = false): string {
  const days = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
  const scheduleHtml = days
    .map((d) => {
      const slot = cfg.schedule[d] ?? { open: "12:00", close: "22:00" };
      return `<div class="grid grid-cols-4 gap-2 items-center text-xs">
        <span class="capitalize font-medium text-stone-200">${d}</span>
        <input name="open_${d}" value="${escapeHtml(slot.open)}" class="bg-stone-950 border border-stone-700 rounded px-2 py-1.5" />
        <input name="close_${d}" value="${escapeHtml(slot.close)}" class="bg-stone-950 border border-stone-700 rounded px-2 py-1.5" />
        <label class="flex items-center gap-1.5 text-stone-400">
          <input type="checkbox" name="closed_${d}" value="1" ${slot.closed ? "checked" : ""} /> Cerrado
        </label>
      </div>`;
    })
    .join("");

  return `
    <div class="mb-5">
      <h1 class="text-2xl font-bold">Configuración del Restaurante</h1>
      <p class="text-sm text-stone-400">Datos del negocio, horarios, modelo de IA, cuotas y límites operativos.</p>
    </div>

    <div class="mb-5 p-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-300 flex items-center justify-between gap-3 flex-wrap">
      <span>Tono, velocidad de respuesta, estilo de mensaje, estado, superpoderes y nombre del bot ahora se gestionan en <strong class="text-stone-100">Mi agente → Ajustes</strong>.</span>
      <a href="/admin/agent-settings" class="px-3 py-1.5 rounded-lg bg-orange-600/20 border border-orange-500/40 text-orange-300 hover:bg-orange-600/30 font-semibold shrink-0">Ir a Ajustes del Agente</a>
    </div>

    ${saved ? `<div class="mb-4 p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/50 text-xs text-emerald-200">Configuración guardada correctamente.</div>` : ""}

    <form method="POST" action="/admin/settings" class="space-y-6">
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <h2 class="md:col-span-2 text-base font-semibold">Datos del restaurante</h2>
        <div class="md:col-span-2">
          <label class="text-xs text-stone-400">Nombre del restaurante</label>
          <input name="restaurant_name" value="${escapeHtml(cfg.restaurantName)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Teléfono principal</label>
          <input name="phone" value="${escapeHtml(cfg.phone)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Dirección principal</label>
          <input name="address" value="${escapeHtml(cfg.address)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Email para privacidad / contacto</label>
          <input name="privacy_email" value="${escapeHtml(cfg.privacyEmail)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Zona horaria (IANA)</label>
          <input name="timezone" value="${escapeHtml(cfg.timezone)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div class="md:col-span-2">
          <label class="text-xs text-stone-400">Sedes (JSON: [{"name","address","phone"}])</label>
          <textarea name="branches_json" rows="2" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-xs font-mono">${escapeHtml(JSON.stringify(cfg.branches))}</textarea>
        </div>
        <div class="md:col-span-2">
          <label class="text-xs text-stone-400">Notas de domicilio</label>
          <input name="delivery_notes" value="${escapeHtml(cfg.deliveryNotes)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
      </div>

      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-semibold">Horarios de atención y cupo</h2>
          <div class="flex items-center gap-2 text-xs">
            <span class="text-stone-400">Cupo máx. personas/franja:</span>
            <input name="max_party_per_slot" type="number" min="1" value="${cfg.maxPartyPerSlot}" class="w-20 bg-stone-950 border border-stone-700 rounded px-2 py-1" />
          </div>
        </div>
        <div class="space-y-2">${scheduleHtml}</div>
      </div>

      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <h2 class="md:col-span-2 text-base font-semibold">Modelo IA, Cuotas y Topes Operativos</h2>
        <div>
          <label class="text-xs text-stone-400">Modelo IA (Chat Completions)</label>
          <select name="llm_model" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm">
            <option value="">Predeterminado (${escapeHtml(cfg.llmProvider)})</option>
            ${CURATED_MODELS.map((m) => `<option value="${escapeHtml(m.id)}" ${cfg.llmModel === m.id ? "selected" : ""}>${escapeHtml(m.label)} · ${escapeHtml(m.provider)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="text-xs text-stone-400">API Key propia (opcional, sobrescribe env)</label>
          <input name="llm_api_key" type="password" value="${escapeHtml(cfg.llmApiKey)}" placeholder="Dejar vacío para usar secreto del Worker" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Tope diario de turnos</label>
          <input name="daily_turn_cap" type="number" min="5" max="500" value="${cfg.dailyTurnCap}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Pausa por handoff (minutos)</label>
          <input name="takeover_minutes" type="number" min="5" max="1440" value="${cfg.takeoverMinutes}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Mensajes WhatsApp gratis / mes</label>
          <input name="wa_free_monthly_limit" type="number" min="0" max="100000" value="${cfg.waFreeMonthlyLimit}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Costo USD por mensaje WhatsApp extra</label>
          <input name="wa_msg_cost_usd" type="number" step="0.0001" min="0" max="1" value="${cfg.waMsgCostUsd}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div class="md:col-span-2">
          <label class="text-xs text-stone-400">URL de reseñas (Google Maps, etc.)</label>
          <input name="review_url" value="${escapeHtml(cfg.reviewUrl)}" placeholder="https://g.page/r/..." class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div class="md:col-span-2">
          <label class="text-xs text-stone-400">Mensaje de despedida opt-out</label>
          <input name="opt_out_message" value="${escapeHtml(cfg.optOutMessage)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
      </div>

      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="md:col-span-2 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 class="text-base font-semibold">Pantallas de Cocina (PINs de acceso)</h2>
            <p class="text-xs text-stone-400 mt-0.5">Cada cocina accede con su propio PIN sin ver pedidos de la otra sede ni el panel financiero.</p>
          </div>
          <div class="flex items-center gap-2 text-xs">
            <a href="/cocina/oculta" target="_blank" class="px-2.5 py-1 rounded-lg bg-orange-600/20 border border-orange-500/40 text-orange-300 hover:bg-orange-600/30">Abrir Cocina Oculta ↗</a>
            <a href="/cocina/local" target="_blank" class="px-2.5 py-1 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30">Abrir Cocina Local ↗</a>
          </div>
        </div>
        <div>
          <label class="text-xs text-stone-400">PIN Cocina Oculta (Domicilios)</label>
          <input name="kitchen_oculta_pin" value="${escapeHtml(cfg.kitchenOcultaPin)}" placeholder="1111" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono" />
        </div>
        <div>
          <label class="text-xs text-stone-400">PIN Cocina del Local (Mesas &amp; Recoger)</label>
          <input name="kitchen_local_pin" value="${escapeHtml(cfg.kitchenLocalPin)}" placeholder="2222" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono" />
        </div>
      </div>

      <div class="flex justify-end">
        <button class="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-sm font-semibold text-white">Guardar configuración</button>
      </div>
    </form>
  `;
}
