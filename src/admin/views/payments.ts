import { escapeHtml } from "../../public/privacy";
import type { PaymentMethodRow } from "../../db/payments";

function renderPaymentLogo(slug: string, color: string): string {
  const s = slug.toLowerCase();
  if (s === "efectivo") {
    return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white" style="background:#16A34A;"><i data-lucide="banknote" class="w-4 h-4"></i></div>`;
  }
  if (s === "nequi") {
    return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-black text-white text-sm" style="background:#DA0081;">N</div>`;
  }
  if (s === "daviplata") {
    return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-black text-white text-sm" style="background:#ED1C27;">DP</div>`;
  }
  if (s === "breb") {
    return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-black text-white text-xs" style="background:#00A859;">Bre-B</div>`;
  }
  if (s === "cuenta-ahorro") {
    return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white" style="background:#2563EB;"><i data-lucide="landmark" class="w-4 h-4"></i></div>`;
  }
  if (s === "bold") {
    return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-black text-white text-xs" style="background:#FF2947;">Bold</div>`;
  }
  return `<div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white" style="background:${escapeHtml(color)};"><i data-lucide="wallet" class="w-4 h-4"></i></div>`;
}

export function renderPaymentsView(methods: PaymentMethodRow[], baseUrl: string): string {
  const enabledCount = methods.filter((m) => m.enabled === 1).length;

  const cardsHtml = methods
    .map((m) => {
      const active = m.enabled === 1;
      const borderStyle = active
        ? `border-color: color-mix(in srgb, ${m.accent_color} 55%, #292524); box-shadow: inset 0 -20px 32px -28px ${m.accent_color}55;`
        : "";
      const cardPreviewUrl = `${baseUrl.replace(/\/$/, "")}/pagos/${encodeURIComponent(m.slug)}?preview=1`;

      const isCash = m.slug.toLowerCase() === "efectivo";
      const accountPlaceholder = isCash
        ? "Ej. Contra entrega o en caja / Cambio hasta $100.000"
        : "Ej. 300 123 4567 o link de pago";
      const holderLabel = isCash ? "Cobertura / Sedes donde aplica" : "Titular / Banco";
      const holderPlaceholder = isCash
        ? "Ej. Domicilios y pagos en caja del local"
        : "Nombre titular o banco (opcional)";

      const qrSectionHtml = isCash
        ? `<div class="p-3 rounded-lg bg-stone-950 border border-stone-800">
            <div class="flex items-center justify-between gap-2 mb-2">
              <span class="text-[11px] font-medium text-stone-300">Recaudo Físico</span>
              <span class="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">Sin QR</span>
            </div>
            <input type="hidden" class="pm-qr-data" value="" />
            <div class="flex flex-col items-center justify-center min-h-[84px] rounded border border-dashed border-stone-800 bg-stone-900/60 p-3 text-center gap-1.5">
              <i data-lucide="banknote" class="w-5 h-5 text-emerald-400"></i>
              <span class="text-[11px] text-stone-400 leading-snug">Pago directo en efectivo al domiciliario o en la caja del local.</span>
            </div>
          </div>`
        : `<div class="p-3 rounded-lg bg-stone-950 border border-stone-800">
            <div class="flex items-center justify-between gap-2 mb-2">
              <span class="text-[11px] font-medium text-stone-300">Código QR</span>
              <div class="flex items-center gap-2">
                <label class="text-[11px] px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer">
                  Adjuntar QR
                  <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" onchange="handleQrFile(this)" />
                </label>
                <button type="button" onclick="clearQr(this)" class="pm-clear-qr text-[11px] px-2 py-1 rounded bg-red-900/40 text-red-200 hover:bg-red-800/50 ${m.qr_data_url ? "" : "hidden"}">Quitar</button>
              </div>
            </div>
            <input type="hidden" class="pm-qr-data" value="${escapeHtml(m.qr_data_url || "")}" />
            <div class="pm-qr-preview flex items-center justify-center min-h-[84px] rounded border border-dashed border-stone-800 bg-stone-900/60 p-2">
              ${
                m.qr_data_url
                  ? `<img src="${escapeHtml(m.qr_data_url)}" alt="QR ${escapeHtml(m.name)}" class="max-h-32 rounded bg-white p-1" />`
                  : `<span class="text-[11px] text-stone-500">Sin QR adjunto</span>`
              }
            </div>
          </div>`;

      return `<div class="payment-card bg-stone-900 border border-stone-800 rounded-xl p-5 flex flex-col justify-between transition"
        data-id="${escapeHtml(m.id)}"
        data-accent="${escapeHtml(m.accent_color)}"
        style="${borderStyle}">
        <div>
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="flex items-center gap-2.5 min-w-0">
              ${renderPaymentLogo(m.slug, m.accent_color)}
              <div class="min-w-0">
                <h2 class="font-bold text-sm text-stone-100 truncate">${escapeHtml(m.name)}</h2>
                <a href="${escapeHtml(cardPreviewUrl)}" target="_blank" class="text-[11px] text-orange-400 hover:underline">Ver tarjeta cliente ↗</a>
              </div>
            </div>
            <button type="button" onclick="togglePayment('${escapeHtml(m.id)}', this)"
              class="pm-toggle px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer shrink-0 ${
                active
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                  : "bg-stone-800 text-stone-400 border-stone-700"
              }">
              ${active ? "Activo" : "Inactivo"}
            </button>
          </div>

          <div class="space-y-2.5">
            <div>
              <label class="text-[11px] text-stone-400">${escapeHtml(m.account_label)}</label>
              <input type="text" class="pm-account w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-stone-100"
                value="${escapeHtml(m.account_number)}" placeholder="${escapeHtml(accountPlaceholder)}" />
            </div>
            <div>
              <label class="text-[11px] text-stone-400">${escapeHtml(holderLabel)}</label>
              <input type="text" class="pm-holder w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-stone-100"
                value="${escapeHtml(m.holder_name)}" placeholder="${escapeHtml(holderPlaceholder)}" />
            </div>
            <div>
              <label class="text-[11px] text-stone-400">Instrucciones para el cliente</label>
              <textarea rows="2" class="pm-inst w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-stone-100">${escapeHtml(m.instructions)}</textarea>
            </div>

            ${qrSectionHtml}
          </div>
        </div>

        <div class="mt-4 pt-3 border-t border-stone-800 flex items-center justify-between gap-2">
          <button type="button" onclick="savePayment('${escapeHtml(m.id)}', this)"
            class="flex-1 py-2 px-3 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer transition">
            Guardar cambios
          </button>
          ${
            m.sort > 10
              ? `<form method="POST" action="/admin/payments/${encodeURIComponent(m.id)}/delete" onsubmit="return confirm('¿Eliminar este medio de pago?')">
                   <button class="py-2 px-2.5 rounded-lg bg-red-900/40 hover:bg-red-800/60 text-xs text-red-200">Eliminar</button>
                 </form>`
              : ""
          }
        </div>
      </div>`;
    })
    .join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div>
        <h1 class="text-2xl font-bold">Medios de pago</h1>
        <p class="text-sm text-stone-400">Configura tus cuentas y códigos QR de Colombia. Cuando un cliente hace un pedido, el agente le envía la tarjeta para copiar el número o escanear el QR.</p>
      </div>
      <div class="flex items-center gap-2">
        <span class="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-200">
          <span id="pmActiveCount" class="text-emerald-400 font-bold">${enabledCount}</span> / ${methods.length} activos
        </span>
        <button type="button" onclick="openAddPaymentModal()" class="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer">+ Agregar medio</button>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
      ${cardsHtml}
    </div>

    <!-- Modal Agregar medio personalizado -->
    <div id="addPaymentModal" class="hidden fixed inset-0 bg-black/70 z-50 items-center justify-center p-4">
      <div class="bg-stone-900 border border-stone-700 rounded-xl max-w-md w-full p-5">
        <h2 class="text-lg font-bold mb-4">Agregar medio de pago</h2>
        <form method="POST" action="/admin/payments" class="space-y-3">
          <div>
            <label class="text-xs text-stone-400">Nombre *</label>
            <input name="name" required placeholder="Ej. Bancolombia, Dale!, RappiPay" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="text-xs text-stone-400">Etiqueta del campo</label>
            <input name="account_label" value="Número / Cuenta" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="text-xs text-stone-400">Número / Cuenta / Link</label>
            <input name="account_number" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="text-xs text-stone-400">Titular / Banco</label>
            <input name="holder_name" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
          </div>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" name="enabled" value="1" checked />
            <span>Activar inmediatamente</span>
          </label>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeAddPaymentModal()" class="px-3 py-2 rounded-lg bg-stone-800 text-xs">Cancelar</button>
            <button class="px-4 py-2 rounded-lg bg-orange-600 text-xs font-semibold text-white">Crear</button>
          </div>
        </form>
      </div>
    </div>

    <script>
      function refreshActiveCount() {
        let count = 0;
        document.querySelectorAll(".pm-toggle").forEach((b) => {
          if (b.textContent.trim() === "Activo") count++;
        });
        const el = document.getElementById("pmActiveCount");
        if (el) el.textContent = String(count);
      }

      async function togglePayment(id, btn) {
        btn.disabled = true;
        try {
          const res = await fetch("/admin/payments/" + encodeURIComponent(id) + "/toggle", { method: "POST" });
          const data = await res.json();
          if (!data.ok) return;
          const active = data.enabled === 1;
          const card = btn.closest(".payment-card");
          const accent = card.dataset.accent || "#ea580c";
          btn.textContent = active ? "Activo" : "Inactivo";
          btn.className = "pm-toggle px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer shrink-0 " +
            (active ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : "bg-stone-800 text-stone-400 border-stone-700");
          card.style.cssText = active
            ? "border-color: color-mix(in srgb, " + accent + " 55%, #292524); box-shadow: inset 0 -20px 32px -28px " + accent + "55;"
            : "";
          refreshActiveCount();
        } finally {
          btn.disabled = false;
        }
      }

      function handleQrFile(input) {
        const file = input.files[0];
        if (!file) return;
        const card = input.closest(".payment-card");
        const reader = new FileReader();
        reader.onload = function(ev) {
          const img = new Image();
          img.onload = function() {
            const maxDim = 600;
            let w = img.width, h = img.height;
            if (w > maxDim || h > maxDim) {
              const ratio = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * ratio);
              h = Math.round(h * ratio);
            }
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL("image/png");
            card.querySelector(".pm-qr-data").value = dataUrl;
            const preview = card.querySelector(".pm-qr-preview");
            preview.innerHTML = "";
            const outImg = document.createElement("img");
            outImg.src = dataUrl;
            outImg.className = "max-h-32 rounded bg-white p-1";
            preview.appendChild(outImg);
            card.querySelector(".pm-clear-qr").classList.remove("hidden");
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
        input.value = "";
      }

      function clearQr(btn) {
        const card = btn.closest(".payment-card");
        card.querySelector(".pm-qr-data").value = "";
        card.querySelector(".pm-qr-preview").innerHTML = '<span class="text-[11px] text-stone-500">Sin QR adjunto</span>';
        btn.classList.add("hidden");
      }

      async function savePayment(id, btn) {
        const card = btn.closest(".payment-card");
        const payload = {
          accountNumber: card.querySelector(".pm-account").value,
          holderName: card.querySelector(".pm-holder").value,
          instructions: card.querySelector(".pm-inst").value,
          qrDataUrl: card.querySelector(".pm-qr-data").value || null,
        };
        btn.disabled = true;
        const prev = btn.textContent;
        btn.textContent = "Guardando...";
        try {
          const res = await fetch("/admin/payments/" + encodeURIComponent(id), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok) {
            alert(data.error || "No se pudo guardar");
            btn.textContent = prev;
          } else {
            btn.textContent = "Guardado ✓";
            btn.classList.remove("bg-orange-600");
            btn.classList.add("bg-emerald-600");
            setTimeout(() => {
              btn.textContent = prev;
              btn.classList.add("bg-orange-600");
              btn.classList.remove("bg-emerald-600");
            }, 1500);
          }
        } finally {
          btn.disabled = false;
        }
      }

      function openAddPaymentModal() {
        const m = document.getElementById("addPaymentModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }
      function closeAddPaymentModal() {
        const m = document.getElementById("addPaymentModal");
        m.classList.add("hidden"); m.classList.remove("flex");
      }
    </script>
  `;
}
