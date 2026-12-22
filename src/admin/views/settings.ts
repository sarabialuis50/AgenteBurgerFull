import { escapeHtml } from "../../public/privacy";
import type { RestaurantConfig } from "../../config";
import { PLAN_LABELS, planAllowsSection, planFeature } from "../../plans";
import { CURATED_MODELS, DEEPSEEK_ANALYTICS_MODELS } from "../../llm/provider";

export function renderSettingsView(
  cfg: RestaurantConfig,
  saved = false,
  envStatus: { hasWaToken: boolean; hasTgToken: boolean; hasResendKey: boolean } = {
    hasWaToken: false,
    hasTgToken: false,
    hasResendKey: false,
  },
): string {
  const kitchenLocked = !planAllowsSection(cfg.plan, "kds-oculta");
  const kitchenPlanLabel = PLAN_LABELS[planFeature("kds-oculta")?.required ?? "plus"];
  const kitchenBadge = kitchenLocked
    ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none border bg-cyan-500/15 text-cyan-800 border-cyan-500/40">Plus</span>`
    : "";
  const kitchenButtons = kitchenLocked
    ? `<span title="Disponible en Plan ${kitchenPlanLabel}" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-700 text-stone-500 opacity-70 cursor-not-allowed select-none">
         <i data-lucide="lock" class="w-3 h-3"></i> Abrir Cocina Oculta
       </span>
       <span title="Disponible en Plan ${kitchenPlanLabel}" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-700 text-stone-500 opacity-70 cursor-not-allowed select-none">
         <i data-lucide="lock" class="w-3 h-3"></i> Abrir Cocina Local
       </span>`
    : `<a href="/cocina/oculta" target="_blank" class="px-2.5 py-1 rounded-lg bg-orange-600/20 border border-orange-500/40 text-orange-300 hover:bg-orange-600/30">Abrir Cocina Oculta ↗</a>
       <a href="/cocina/local" target="_blank" class="px-2.5 py-1 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30">Abrir Cocina Local ↗</a>`;
  const kitchenInputs = kitchenLocked
    ? `<div>
         <label class="text-xs text-stone-400">PIN Cocina Oculta (Domicilios)</label>
         <input name="kitchen_oculta_pin" disabled placeholder="Bloqueado · Plan ${kitchenPlanLabel}" class="w-full mt-1 bg-stone-950/60 border border-stone-800 rounded-lg px-3 py-2 text-sm font-mono text-stone-500 cursor-not-allowed" />
       </div>
       <div>
         <label class="text-xs text-stone-400">PIN Cocina del Local (Mesas &amp; Recoger)</label>
         <input name="kitchen_local_pin" disabled placeholder="Bloqueado · Plan ${kitchenPlanLabel}" class="w-full mt-1 bg-stone-950/60 border border-stone-800 rounded-lg px-3 py-2 text-sm font-mono text-stone-500 cursor-not-allowed" />
       </div>`
    : `<div>
         <label class="text-xs text-stone-400">PIN Cocina Oculta (Domicilios)</label>
         <input name="kitchen_oculta_pin" value="${escapeHtml(cfg.kitchenOcultaPin)}" placeholder="1111" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono" />
       </div>
       <div>
         <label class="text-xs text-stone-400">PIN Cocina del Local (Mesas &amp; Recoger)</label>
         <input name="kitchen_local_pin" value="${escapeHtml(cfg.kitchenLocalPin)}" placeholder="2222" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono" />
       </div>`;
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
      <a href="/admin/agent-settings" class="px-3 py-1.5 rounded-lg bg-orange-600/15 hover:bg-orange-600 border border-orange-500/40 hover:border-orange-500 text-orange-700 hover:text-white font-semibold shrink-0 transition">Ir a Ajustes del Agente</a>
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
        <div>
          <label class="text-xs text-stone-400">Costo de domicilio (COP)</label>
          <input name="delivery_fee" type="number" min="0" step="500" value="${cfg.deliveryFee}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono" />
          <p class="text-[10px] text-stone-500 mt-1">Se suma al total de los pedidos a domicilio y aparece en el resumen del cliente.</p>
        </div>
      </div>

      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="md:col-span-2">
          <h2 class="text-base font-semibold">Menú digital y app de pedidos</h2>
          <p class="text-xs text-stone-400 mt-0.5">Enlace externo que el agente puede ofrecer al cliente. Si lo dejas vacío, el agente solo toma pedidos con el menú del restaurante.</p>
        </div>
        <div>
          <label class="text-xs text-stone-400">Enlace (URL)</label>
          <input name="digital_menu_url" type="url" value="${escapeHtml(cfg.digitalMenuUrl)}" placeholder="https://tu-app.com/menu" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Etiqueta</label>
          <input name="digital_menu_label" value="${escapeHtml(cfg.digitalMenuLabel)}" placeholder="Menú digital" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <label class="md:col-span-2 flex items-start gap-2 text-xs text-stone-300 cursor-pointer">
          <input type="checkbox" name="digital_menu_offer" value="1" ${cfg.offerDigitalMenu ? "checked" : ""} class="mt-0.5 w-4 h-4 rounded accent-orange-500" />
          <span>Ofrecer el menú digital al iniciar una conversación nueva (el cliente elige entre pedir por aquí o recibir el enlace).</span>
        </label>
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
        <div class="md:col-span-2">
          <h2 class="text-base font-semibold">Chat del Agente (OpenAI · Solo mensajes de clientes)</h2>
          <p class="text-xs text-stone-400 mt-0.5">Este modelo responde exclusivamente los chats de WhatsApp, Instagram, Messenger, Telegram y Widget Web.</p>
        </div>
        <div>
          <label class="text-xs text-stone-400">Modelo IA del Chat (OpenAI Chat Completions)</label>
          <select name="llm_model" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm">
            <option value="">Predeterminado (${escapeHtml(cfg.llmProvider)})</option>
            ${CURATED_MODELS.map((m) => `<option value="${escapeHtml(m.id)}" ${cfg.llmModel === m.id ? "selected" : ""}>${escapeHtml(m.label)} · ${escapeHtml(m.provider)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="text-xs text-stone-400">API Key OpenAI / Chat (opcional, sobrescribe env)</label>
          <input name="llm_api_key" type="password" value="${escapeHtml(cfg.llmApiKey)}" placeholder="Dejar vacío para usar OPENAI_API_KEY del Worker" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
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
            <h2 class="text-base font-semibold">Motor DeepSeek · Exclusivo para Análisis IA (BI)</h2>
            <p class="text-xs text-stone-400 mt-0.5">DeepSeek se encarga de todo el sistema de Análisis IA (Consultor financiero, diagnóstico y recomendaciones), separado de OpenAI.</p>
          </div>
          <a href="/admin/ai-analytics?tab=consultor" class="px-2.5 py-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600 border border-emerald-500/40 hover:border-emerald-500 text-emerald-700 hover:text-white text-xs font-semibold transition">Abrir Análisis IA →</a>
        </div>
        <div>
          <label class="text-xs text-stone-400">Modelo DeepSeek para Análisis IA</label>
          <select name="deepseek_model" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm">
            ${DEEPSEEK_ANALYTICS_MODELS.map((m) => `<option value="${escapeHtml(m.id)}" ${cfg.deepseekModel === m.id ? "selected" : ""}>${escapeHtml(m.label)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="text-xs text-stone-400">API Key DeepSeek (opcional, sobrescribe DEEPSEEK_API_KEY)</label>
          <input name="deepseek_api_key" type="password" value="${escapeHtml(cfg.deepseekApiKey)}" placeholder="sk-... (o configura DEEPSEEK_API_KEY en .dev.vars)" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
      </div>

      <div id="alertas-externas" class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-4">
        <div class="flex items-start justify-between flex-wrap gap-2">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-base font-semibold">Alertas Externas al Admin · Solo Transferencia a Humano</h2>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-300 border border-rose-500/35">Solo Handoff Humano</span>
            </div>
            <p class="text-xs text-stone-400 mt-1">
              WhatsApp, Telegram y Email se utilizan <strong>exclusivamente</strong> cuando el agente no tiene respuesta o transfiere una conversación a un humano.
              Los <strong>Nuevos pedidos confirmados</strong> y <strong>Nuevas reservas de mesa</strong> se alertan directamente en la campana y notificaciones en vivo del Panel de Administración.
            </p>
          </div>
        </div>

        <input type="hidden" name="alerts_section_present" value="1" />

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="p-3.5 rounded-xl bg-stone-950/70 border border-stone-800 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <label class="flex items-center gap-2 text-xs font-semibold text-stone-100 cursor-pointer">
                <input type="checkbox" name="alert_handoff_whatsapp" value="1" ${cfg.alertHandoffWhatsapp ? "checked" : ""} />
                <span>WhatsApp</span>
              </label>
              <span class="text-[10px] px-1.5 py-0.5 rounded border ${
                envStatus.hasWaToken
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                  : "bg-amber-500/15 text-amber-300 border-amber-500/35"
              }">${envStatus.hasWaToken ? "API lista" : "Falta token WA"}</span>
            </div>
            <div>
              <label class="text-[11px] text-stone-400">Número WhatsApp del Admin</label>
              <input name="owner_wa_number" value="${escapeHtml(cfg.ownerWaNumber)}" placeholder="573001234567" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs font-mono" />
            </div>
          </div>

          <div class="p-3.5 rounded-xl bg-stone-950/70 border border-stone-800 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <label class="flex items-center gap-2 text-xs font-semibold text-stone-100 cursor-pointer">
                <input type="checkbox" name="alert_handoff_telegram" value="1" ${cfg.alertHandoffTelegram ? "checked" : ""} />
                <span>Telegram</span>
              </label>
              <span class="text-[10px] px-1.5 py-0.5 rounded border ${
                envStatus.hasTgToken
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                  : "bg-amber-500/15 text-amber-300 border-amber-500/35"
              }">${envStatus.hasTgToken ? "Bot listo" : "Falta token TG"}</span>
            </div>
            <div>
              <label class="text-[11px] text-stone-400">Chat ID de Telegram (personal o grupo)</label>
              <input name="owner_telegram_chat_id" value="${escapeHtml(cfg.ownerTelegramChatId)}" placeholder="Ej. 123456789 o -100..." class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs font-mono" />
            </div>
          </div>

          <div class="p-3.5 rounded-xl bg-stone-950/70 border border-stone-800 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <label class="flex items-center gap-2 text-xs font-semibold text-stone-100 cursor-pointer">
                <input type="checkbox" name="alert_handoff_email" value="1" ${cfg.alertHandoffEmail ? "checked" : ""} />
                <span>Email (Resend)</span>
              </label>
              <span class="text-[10px] px-1.5 py-0.5 rounded border ${
                envStatus.hasResendKey
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                  : "bg-amber-500/15 text-amber-300 border-amber-500/35"
              }">${envStatus.hasResendKey ? "Resend listo" : "Falta RESEND_API_KEY"}</span>
            </div>
            <div>
              <label class="text-[11px] text-stone-400">Correo electrónico del Admin</label>
              <input name="owner_email" type="email" value="${escapeHtml(cfg.ownerEmail)}" placeholder="admin@restaurante.com" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs" />
            </div>
          </div>
        </div>

        <div class="flex items-center justify-between gap-3 flex-wrap pt-1">
          <div class="flex items-center gap-2.5 flex-wrap">
            <button type="button" id="btn-test-handoff-alert" class="px-3.5 py-2 rounded-lg bg-orange-600/15 hover:bg-orange-600 border border-orange-500/40 hover:border-orange-500 text-xs font-semibold text-orange-700 hover:text-white cursor-pointer transition">
              Enviar alerta de prueba
            </button>
            <span id="handoff-test-result" class="text-xs text-stone-400"></span>
          </div>
          <span class="text-[11px] text-stone-500">Guarda cambios abajo antes de probar si editaste algún campo.</span>
        </div>
      </div>

      <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="md:col-span-2 flex items-center justify-between flex-wrap gap-2">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-base font-semibold">Pantallas de Cocina (PINs de acceso)</h2>
              ${kitchenBadge}
            </div>
            <p class="text-xs text-stone-400 mt-0.5">${kitchenLocked ? `Disponible en Plan ${kitchenPlanLabel}. Las pantallas de cocina y sus PIN están bloqueados en el plan actual.` : "Cada cocina accede con su propio PIN sin ver pedidos de la otra sede ni el panel financiero."}</p>
          </div>
          <div class="flex items-center gap-2 text-xs">
            ${kitchenButtons}
          </div>
        </div>
        ${kitchenInputs}
        ${kitchenLocked ? `<p class="md:col-span-2 text-[11px] text-stone-500">Los PIN se habilitan al contratar el Plan ${kitchenPlanLabel}. El plan lo controla tu proveedor de servicio.</p>` : ""}
      </div>

      <div class="flex justify-end">
        <button class="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-sm font-semibold text-white">Guardar configuración</button>
      </div>
    </form>

    <script>
      (function () {
        var btn = document.getElementById("btn-test-handoff-alert");
        var out = document.getElementById("handoff-test-result");
        if (!btn || !out) return;
        btn.addEventListener("click", async function () {
          btn.disabled = true;
          out.className = "text-xs text-stone-400";
          out.textContent = "Enviando prueba...";
          try {
            var res = await fetch("/admin/settings/test-handoff-alert", { method: "POST" });
            var data = await res.json();
            if (data.sent && data.sent.length > 0) {
              out.className = "text-xs text-emerald-400 font-medium";
              out.textContent = "Enviado por: " + data.sent.join(", ") + (data.errors && data.errors.length ? " · Errores: " + data.errors.map(function (e) { return e.channel + " (" + e.error + ")"; }).join(", ") : "");
            } else if (data.errors && data.errors.length > 0) {
              out.className = "text-xs text-rose-400";
              out.textContent = "Error al enviar: " + data.errors.map(function (e) { return e.channel + " (" + e.error + ")"; }).join(", ");
            } else {
              out.className = "text-xs text-amber-300";
              out.textContent = "No hay ningún canal externo activo con destinatario y token configurados.";
            }
          } catch (e) {
            out.className = "text-xs text-rose-400";
            out.textContent = "Error de red al probar alertas externas.";
          } finally {
            btn.disabled = false;
          }
        });
      })();
    </script>
  `;
}
