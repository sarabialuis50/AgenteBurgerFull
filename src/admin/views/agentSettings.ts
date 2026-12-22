import { escapeHtml } from "../../public/privacy";
import type { MessageStyle, RestaurantConfig, TonePreset } from "../../config";
import { PLAN_LABELS, planAllowsSection, planFeature } from "../../plans";

const SPEED_OPTIONS: { seconds: number; title: string; subtitle: string; badge?: string }[] = [
  {
    seconds: 2,
    title: "Ultra rápido",
    subtitle: "Espera brevemente para chats muy ágiles (2 segundos).",
  },
  {
    seconds: 5,
    title: "Rápido",
    subtitle: "Agrupa mensajes seguidos brevemente y ahorra tokens (5 segundos).",
    badge: "Recomendado",
  },
  {
    seconds: 15,
    title: "Normal",
    subtitle: "Espera un poco por si el cliente hace varias preguntas seguidas (15 segundos).",
  },
  {
    seconds: 30,
    title: "Pausado",
    subtitle: "Espera más tiempo para juntar todo el mensaje en una sola respuesta (30 segundos).",
  },
];

const TONE_OPTIONS: { id: TonePreset; icon: string; title: string; subtitle: string }[] = [
  {
    id: "calido",
    icon: "smile",
    title: "Cálido",
    subtitle: "Amable y cercano, como un amigo.",
  },
  {
    id: "formal",
    icon: "briefcase",
    title: "Formal",
    subtitle: "Serio y profesional, trato de usted.",
  },
  {
    id: "divertido",
    icon: "sparkles",
    title: "Divertido",
    subtitle: "Relajado y con buen humor.",
  },
];

const STYLE_OPTIONS: { id: MessageStyle; icon: string; title: string; subtitle: string }[] = [
  {
    id: "unico",
    icon: "align-left",
    title: "Un solo mensaje",
    subtitle: "Todo en una respuesta completa y ordenada.",
  },
  {
    id: "equilibrado",
    icon: "columns-2",
    title: "Equilibrado",
    subtitle: "Divide solo cuando la respuesta es larga (1 o 2 bloques).",
  },
  {
    id: "burbujas",
    icon: "messages-square",
    title: "Burbujas cortas",
    subtitle: "Muchas burbujas cortas, estilo chat.",
  },
];

function snapSpeedPreset(currentSeconds: number): number {
  let best = SPEED_OPTIONS[0].seconds;
  let bestDiff = Math.abs(currentSeconds - best);
  for (const opt of SPEED_OPTIONS) {
    const diff = Math.abs(currentSeconds - opt.seconds);
    if (diff < bestDiff) {
      best = opt.seconds;
      bestDiff = diff;
    }
  }
  return best;
}

function renderRadioCard(opts: {
  name: string;
  value: string;
  checked: boolean;
  icon: string;
  title: string;
  subtitle: string;
  badge?: string;
}): string {
  return `<label class="block cursor-pointer group">
    <input type="radio" name="${escapeHtml(opts.name)}" value="${escapeHtml(opts.value)}" ${opts.checked ? "checked" : ""} class="peer sr-only" />
    <div class="rounded-lg border border-stone-800 bg-stone-950/70 px-4 py-3 transition peer-checked:border-orange-500/80 peer-checked:bg-orange-500/10 hover:border-stone-700 flex items-start gap-3">
      <div class="mt-1 w-4 h-4 rounded-full border-2 border-stone-600 flex items-center justify-center shrink-0 transition group-has-[:checked]:border-orange-500">
        <span class="w-2 h-2 rounded-full bg-orange-500 scale-0 transition group-has-[:checked]:scale-100"></span>
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 flex-wrap">
          <i data-lucide="${escapeHtml(opts.icon)}" class="w-4 h-4 text-stone-400 shrink-0"></i>
          <span class="text-sm font-semibold text-stone-100">${escapeHtml(opts.title)}</span>
          ${opts.badge ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${escapeHtml(opts.badge)}</span>` : ""}
        </div>
        <p class="text-xs text-stone-400 mt-1">${escapeHtml(opts.subtitle)}</p>
      </div>
    </div>
  </label>`;
}

function renderToggleCard(opts: {
  name: string;
  checked: boolean;
  icon: string;
  title: string;
  subtitle: string;
  disabled?: boolean;
  lockedNote?: string;
}): string {
  const baseCard =
    "rounded-lg border px-4 py-3 flex items-start gap-3 transition";
  const cardCls = opts.disabled
    ? `${baseCard} cursor-not-allowed opacity-60 border-stone-800/70 bg-stone-950/40`
    : `${baseCard} cursor-pointer border-stone-800 bg-stone-950/70 hover:border-stone-700 has-[:checked]:border-orange-500/70 has-[:checked]:bg-orange-500/10`;
  return `<label class="${cardCls}">
    <input type="checkbox" name="${escapeHtml(opts.name)}" value="1" ${opts.checked ? "checked" : ""} ${opts.disabled ? "disabled" : ""} class="mt-0.5 w-4 h-4 rounded accent-orange-500 shrink-0" />
    <div class="min-w-0">
      <div class="flex items-center gap-1.5">
        <i data-lucide="${escapeHtml(opts.icon)}" class="w-3.5 h-3.5 text-orange-400 shrink-0"></i>
        <span class="text-sm font-semibold text-stone-100">${escapeHtml(opts.title)}</span>
      </div>
      <p class="text-xs text-stone-400 mt-0.5">${escapeHtml(opts.subtitle)}</p>
      ${opts.lockedNote ? `<p class="text-[10px] text-orange-300 mt-1">${escapeHtml(opts.lockedNote)}</p>` : ""}
    </div>
  </label>`;
}

export function renderAgentSettingsView(cfg: RestaurantConfig, saved = false): string {
  const selectedSpeed = snapSpeedPreset(cfg.bufferSeconds);

  const toneCards = TONE_OPTIONS.map((t) =>
    renderRadioCard({
      name: "tone_preset",
      value: t.id,
      checked: cfg.tonePreset === t.id,
      icon: t.icon,
      title: t.title,
      subtitle: t.subtitle,
    }),
  ).join("");

  const speedCards = SPEED_OPTIONS.map((s) =>
    renderRadioCard({
      name: "buffer_seconds",
      value: String(s.seconds),
      checked: selectedSpeed === s.seconds,
      icon: s.seconds <= 2 ? "zap" : s.seconds === 5 ? "gauge" : s.seconds === 15 ? "clock" : "timer",
      title: s.title,
      subtitle: s.subtitle,
      badge: s.badge,
    }),
  ).join("");

  const styleCards = STYLE_OPTIONS.map((st) =>
    renderRadioCard({
      name: "message_style",
      value: st.id,
      checked: cfg.messageStyle === st.id,
      icon: st.icon,
      title: st.title,
      subtitle: st.subtitle,
    }),
  ).join("");

  return `
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold">Ajustes del Agente</h1>
        <p class="text-sm text-stone-400">Personalidad, velocidad de respuesta, estilo de chat, superpoderes e identidad de tu asistente.</p>
      </div>
    </div>

    ${saved ? `<div class="mb-5 p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/50 text-xs text-emerald-200 flex items-center gap-2"><i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-400 shrink-0"></i><span>Ajustes del agente guardados correctamente.</span></div>` : ""}

    <form method="POST" action="/admin/agent-settings" class="space-y-6">
      <section class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-3">
        <div>
          <h2 class="text-base font-semibold text-stone-100">Tono</h2>
          <p class="text-xs text-stone-400 mt-0.5">Cómo le habla el bot a sus clientes.</p>
        </div>
        <div class="space-y-2.5">${toneCards}</div>
      </section>

      <section class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-4">
        <div>
          <h2 class="text-base font-semibold text-stone-100">Velocidad de respuesta</h2>
          <p class="text-xs text-stone-400 mt-0.5">Responde al instante cuando el cliente inicia el chat y agrupa los mensajes siguientes en un solo turno para ahorrar tokens.</p>
        </div>
        ${renderToggleCard({
          name: "instant_first_reply",
          checked: cfg.instantFirstReply,
          icon: "zap",
          title: "Primera respuesta instantánea (1 segundo)",
          subtitle: "Responde de inmediato cuando el cliente abre la conversación o hace su primera pregunta. Si envía varios mensajes seguidos, espera el tiempo elegido abajo.",
        })}
        <div class="pt-1 space-y-2.5">
          <div class="text-xs font-medium text-stone-300">Espera en las siguientes interacciones (agrupación de mensajes)</div>
          ${speedCards}
        </div>
      </section>

      <section class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-3">
        <div>
          <h2 class="text-base font-semibold text-stone-100">Estilo del mensaje</h2>
          <p class="text-xs text-stone-400 mt-0.5">Cómo envía las respuestas en el chat.</p>
        </div>
        <div class="space-y-2.5">${styleCards}</div>
      </section>

      <section class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-3">
        <div>
          <h2 class="text-base font-semibold text-stone-100">Estado</h2>
          <p class="text-xs text-stone-400 mt-0.5">Encienda o apague el bot (ej. en vacaciones o fuera de servicio).</p>
        </div>
        <div class="space-y-2.5">
          ${renderRadioCard({
            name: "bot_status",
            value: "active",
            checked: cfg.botActive,
            icon: "circle-dot",
            title: "Activo",
            subtitle: "El bot responde a sus clientes.",
          })}
          ${renderRadioCard({
            name: "bot_status",
            value: "paused",
            checked: !cfg.botActive,
            icon: "pause-circle",
            title: "En pausa",
            subtitle: "El bot no responde (útil en vacaciones); guarda los mensajes entrantes.",
          })}
        </div>
      </section>

      <section class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-3">
        <div>
          <h2 class="text-base font-semibold text-stone-100">Superpoderes</h2>
          <p class="text-xs text-stone-400 mt-0.5">Activa o desactiva qué capacidades autónomas puede usar el agente.</p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderToggleCard({
            name: "power_orders",
            checked: cfg.superpowers.orders,
            icon: "shopping-bag",
            title: "Tomar pedidos",
            subtitle: planAllowsSection(cfg.plan, "tables")
              ? "Arma órdenes para domicilio (Cocina Oculta), en mesa o para recoger (Cocina Local) con total exacto."
              : "Arma órdenes para domicilio o para recoger con total exacto.",
          })}
          ${renderToggleCard({
            name: "power_reservations",
            checked: cfg.superpowers.reservations,
            icon: "calendar-check",
            title: "Reservar mesas",
            subtitle: "Consulta mesas disponibles y registra reservas en tu agenda.",
            disabled: !planAllowsSection(cfg.plan, "reservations"),
            lockedNote: `Disponible en Plan ${PLAN_LABELS[planFeature("reservations")?.required ?? "pro"]}. El plan lo controla tu proveedor de servicio.`,
          })}
          ${renderToggleCard({
            name: "power_payments",
            checked: cfg.superpowers.payments,
            icon: "qr-code",
            title: "Enviar medios de pago y QR",
            subtitle: "Comparte Nequi, Daviplata, Bre-B, Bold, PayPal y enlace QR.",
          })}
          ${renderToggleCard({
            name: "power_media",
            checked: cfg.superpowers.media,
            icon: "mic",
            title: "Audios e imágenes",
            subtitle: "Transcribe notas de voz e interpreta fotos enviadas por clientes.",
          })}
          ${renderToggleCard({
            name: "power_handoff",
            checked: cfg.superpowers.handoff,
            icon: "user-check",
            title: "Escalar a un humano",
            subtitle: "Abre ticket y pausa el bot cuando piden hablar con alguien.",
          })}
          ${renderToggleCard({
            name: "followup_enabled",
            checked: cfg.followupEnabled,
            icon: "bell-ring",
            title: "Seguimientos automáticos (24h)",
            subtitle: "Reactiva chats sin cerrar después de 24 horas si no pidieron opt-out.",
          })}
          ${renderToggleCard({
            name: "survey_enabled",
            checked: cfg.surveyEnabled,
            icon: "star",
            title: "Encuestas de reseña",
            subtitle: "Envía el enlace de calificación configurado en Configuración.",
          })}
          ${renderToggleCard({
            name: "power_reviews",
            checked: cfg.superpowers.reviews,
            icon: "message-square-heart",
            title: "Pide reseñas",
            subtitle: `Invita a dejar reseñas en Google a quien quedó contento al terminar un pedido.${cfg.reviewUrl ? "" : " (Agrega tu link de Google en Configuración)."}`,
          })}
        </div>
      </section>

      <section class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-5">
        <div>
          <label class="block text-sm font-semibold text-stone-100">Nombre del bot</label>
          <p class="text-xs text-stone-400 mt-0.5">Cómo se presenta su asistente con los clientes.</p>
          <input name="bot_name" value="${escapeHtml(cfg.botName)}" placeholder="Ej. Burger Full Bot" class="w-full mt-2 bg-stone-950 border border-stone-800 focus:border-orange-500 rounded-lg px-3 py-2 text-sm outline-none" />
        </div>

        <div>
          <label class="block text-sm font-semibold text-stone-100">Información del negocio</label>
          <p class="text-xs text-stone-400 mt-0.5">Horarios especiales, servicios, zonas de cobertura o detalles clave. Editable en vivo — se aplica al guardar, sin re-desplegar.</p>
          <textarea name="business_info" rows="5" placeholder="Ej. Especialidad en hamburguesas artesanales a la parrilla. Domicilios en zona norte y centro..." class="w-full mt-2 bg-stone-950 border border-stone-800 focus:border-orange-500 rounded-lg px-3 py-2 text-xs font-mono outline-none">${escapeHtml(cfg.businessInfo)}</textarea>
        </div>

        <div>
          <label class="block text-sm font-semibold text-stone-100">Instrucciones personalizadas</label>
          <p class="text-xs text-stone-400 mt-0.5">Personalidad o reglas especiales. Déjalo vacío para usar la configuración automática.</p>
          <textarea name="extra_instructions" rows="3" placeholder="Ej. Siempre ofrece combos o bebidas para acompañar." class="w-full mt-2 bg-stone-950 border border-stone-800 focus:border-orange-500 rounded-lg px-3 py-2 text-sm outline-none">${escapeHtml(cfg.extraInstructions)}</textarea>
        </div>

        <div>
          <label class="block text-sm font-semibold text-stone-100">Palabras que piden un humano</label>
          <p class="text-xs text-stone-400 mt-0.5">Si el cliente escribe alguna, el bot pausa la atención automática y avisa a una persona. Sepáralas con comas.</p>
          <input name="handoff_keywords" value="${escapeHtml(cfg.handoffKeywords)}" placeholder="queja, reembolso, hablar con alguien" class="w-full mt-2 bg-stone-950 border border-stone-800 focus:border-orange-500 rounded-lg px-3 py-2 text-sm outline-none" />
        </div>
      </section>

      <div class="flex justify-start">
        <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-orange-600/15 hover:bg-orange-600 border border-orange-500/40 hover:border-orange-500 text-sm font-semibold text-orange-700 hover:text-white cursor-pointer transition">
          <i data-lucide="check" class="w-4 h-4"></i>
          <span>Guardar cambios</span>
        </button>
      </div>
    </form>
  `;
}
