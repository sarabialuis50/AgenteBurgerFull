import { escapeHtml } from "../../public/privacy";
import type { RestaurantTableRow, TableStatus } from "../../db/tables";

export const TABLES_QR_HEAD = `<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"></script>
<style>
  @media print {
    body > aside, header, .no-print, #tableModal { display: none !important; }
    body, .md\\:pl-64, main { padding: 0 !important; margin: 0 !important; background: #fff !important; color: #000 !important; }
    #qrModal { position: static !important; display: flex !important; background: transparent !important; padding: 0 !important; }
    #qrModalCard { border: 2px solid #000 !important; background: #fff !important; color: #000 !important; box-shadow: none !important; }
    #qrModalCard * { color: #000 !important; }
    #qrModalActions { display: none !important; }
  }
</style>`;

const TABLE_STATUS_META: Record<
  TableStatus,
  { label: string; dot: string; badgeCls: string; borderStyle: string }
> = {
  disponible: {
    label: "Desocupada / Disponible",
    dot: "bg-emerald-400",
    badgeCls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    borderStyle: "border-color: rgba(52, 211, 153, 0.35); box-shadow: inset 0 -22px 32px -28px rgba(16, 185, 129, 0.45);",
  },
  ocupada: {
    label: "Ocupada",
    dot: "bg-red-400",
    badgeCls: "bg-red-500/15 text-red-300 border-red-500/40",
    borderStyle: "border-color: rgba(248, 113, 113, 0.35); box-shadow: inset 0 -22px 32px -28px rgba(239, 68, 68, 0.4);",
  },
  reservada: {
    label: "Reservada",
    dot: "bg-amber-400",
    badgeCls: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    borderStyle: "border-color: rgba(251, 191, 36, 0.35);",
  },
  inactiva: {
    label: "Inactiva",
    dot: "bg-stone-500",
    badgeCls: "bg-stone-800 text-stone-400 border-stone-700",
    borderStyle: "",
  },
};

export function renderTablesView(
  tables: RestaurantTableRow[],
  opts?: { restaurantName?: string; baseUrl?: string },
): string {
  const restaurantName = opts?.restaurantName || "Restaurante";
  const baseUrl = (opts?.baseUrl || "").replace(/\/$/, "");
  const zones = [...new Set(tables.map((t) => t.zone))].sort();
  const availableCount = tables.filter((t) => t.status === "disponible").length;
  const occupiedCount = tables.filter((t) => t.status === "ocupada").length;
  const reservedCount = tables.filter((t) => t.status === "reservada").length;
  const availableSeats = tables
    .filter((t) => t.status === "disponible")
    .reduce((sum, t) => sum + t.capacity, 0);

  const cardsHtml = tables
    .map((t) => {
      const meta = TABLE_STATUS_META[t.status] ?? TABLE_STATUS_META.disponible;
      const isAvail = t.status === "disponible";
      const tableJson = escapeHtml(
        JSON.stringify({
          id: t.id,
          name: t.name,
          zone: t.zone,
          capacity: t.capacity,
          status: t.status,
          notes: t.notes,
          sort: t.sort,
        }),
      );

      return `<div class="table-card bg-stone-900 border border-stone-800 rounded-xl p-4 flex flex-col justify-between transition"
        data-id="${escapeHtml(t.id)}"
        data-zone="${escapeHtml(t.zone.toLowerCase())}"
        data-status="${escapeHtml(t.status)}"
        data-cap="${t.capacity}"
        style="${meta.borderStyle}">
        <div>
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="flex items-center gap-2">
                <h2 class="font-bold text-base text-stone-100">${escapeHtml(t.name)}</h2>
                <span class="text-[11px] px-2 py-0.5 rounded bg-stone-800 text-stone-300 border border-stone-700">${escapeHtml(t.zone)}</span>
              </div>
              <div class="text-xs text-stone-400 mt-1">Capacidad: <span class="text-stone-200 font-semibold">${t.capacity} personas</span></div>
            </div>
            <span class="status-badge inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border ${meta.badgeCls}">
              <span class="status-dot w-1.5 h-1.5 rounded-full ${meta.dot}"></span>
              <span class="status-text">${escapeHtml(meta.label)}</span>
            </span>
          </div>

          ${t.notes ? `<p class="text-xs text-stone-400 mt-2.5">${escapeHtml(t.notes)}</p>` : ""}
        </div>

        <div class="mt-4 pt-3 border-t border-stone-800 space-y-2.5">
          <button type="button" onclick="toggleTable('${escapeHtml(t.id)}', this)"
            class="toggle-btn w-full py-2 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              isAvail
                ? "bg-red-500/15 hover:bg-red-500/25 text-red-200 border-red-500/40"
                : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/40"
            }">
            ${isAvail ? "Marcar como Ocupada" : "Marcar como Desocupada / Disponible"}
          </button>

          <div class="flex items-center justify-between gap-2">
            <form method="POST" action="/admin/tables/${encodeURIComponent(t.id)}/status" class="flex items-center gap-1.5 flex-1">
              <select name="status" onchange="this.form.submit()" class="w-full bg-stone-950 border border-stone-700 rounded px-2 py-1 text-xs text-stone-200">
                <option value="disponible" ${t.status === "disponible" ? "selected" : ""}>Disponible</option>
                <option value="ocupada" ${t.status === "ocupada" ? "selected" : ""}>Ocupada</option>
                <option value="reservada" ${t.status === "reservada" ? "selected" : ""}>Reservada</option>
                <option value="inactiva" ${t.status === "inactiva" ? "selected" : ""}>Inactiva</option>
              </select>
            </form>
            <button type="button" data-qr-id="${escapeHtml(t.id)}" data-qr-name="${escapeHtml(t.name)}" data-qr-zone="${escapeHtml(t.zone)}" onclick="openQrModal(this)" class="text-xs px-2.5 py-1 rounded bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/40 text-orange-300 font-semibold cursor-pointer">QR Mesa</button>
            <button type="button" data-table="${tableJson}" onclick="openEditTableModal(this)" class="text-xs px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200">Editar</button>
            <form method="POST" action="/admin/tables/${encodeURIComponent(t.id)}/delete" onsubmit="return confirm('¿Eliminar esta mesa?')">
              <button class="text-xs px-2.5 py-1 rounded bg-red-900/40 hover:bg-red-800/60 text-red-200">Eliminar</button>
            </form>
          </div>
        </div>
      </div>`;
    })
    .join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <h1 class="text-2xl font-bold">Mesas del Restaurante</h1>
          <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider leading-none bg-orange-500/20 text-orange-300 border border-orange-500/40">Pro</span>
        </div>
        <p class="text-sm text-stone-400">El agente de IA solo reserva mesas marcadas como <strong class="text-emerald-300">Desocupada / Disponible</strong> y verifica cruces por fecha y hora.</p>
      </div>
      <div class="flex gap-2">
        <a href="/admin/reservations" class="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200">Ver Reservas</a>
        <button type="button" onclick="openCreateTableModal()" class="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer">+ Agregar mesa</button>
      </div>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Total mesas</div>
        <div id="statTotal" class="text-2xl font-bold text-stone-100 mt-1">${tables.length}</div>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Desocupadas / Disponibles</div>
        <div id="statAvail" class="text-2xl font-bold text-emerald-400 mt-1">${availableCount}</div>
        <div id="statSeats" class="text-xs text-stone-500 mt-0.5">${availableSeats} puestos libres</div>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Ocupadas ahora</div>
        <div id="statOccupied" class="text-2xl font-bold text-red-400 mt-1">${occupiedCount}</div>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
        <div class="text-xs text-stone-400">Reservadas</div>
        <div id="statReserved" class="text-2xl font-bold text-amber-400 mt-1">${reservedCount}</div>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2 mb-5">
      <select id="zoneFilter" onchange="filterTables()" class="bg-stone-900 border border-stone-800 rounded-lg px-3 py-2 text-xs text-stone-100">
        <option value="">Todas las zonas (${tables.length})</option>
        ${zones.map((z) => `<option value="${escapeHtml(z.toLowerCase())}">${escapeHtml(z)}</option>`).join("")}
      </select>
      <select id="statusFilter" onchange="filterTables()" class="bg-stone-900 border border-stone-800 rounded-lg px-3 py-2 text-xs text-stone-100">
        <option value="">Todos los estados</option>
        <option value="disponible">Desocupada / Disponible</option>
        <option value="ocupada">Ocupada</option>
        <option value="reservada">Reservada</option>
        <option value="inactiva">Inactiva</option>
      </select>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      ${cardsHtml || '<div class="col-span-full bg-stone-900 border border-stone-800 rounded-xl p-8 text-center text-stone-400 text-sm">Aún no has creado mesas. Haz clic en "+ Agregar mesa" para configurar tu salón.</div>'}
    </div>

    <!-- Modal Crear / Editar Mesa -->
    <div id="tableModal" class="hidden fixed inset-0 bg-black/70 z-50 items-center justify-center p-4">
      <div class="bg-stone-900 border border-stone-700 rounded-xl max-w-md w-full p-5">
        <h2 id="tableModalTitle" class="text-lg font-bold mb-4">Agregar mesa</h2>
        <form id="tableForm" method="POST" action="/admin/tables" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-stone-400">Nombre / Número *</label>
              <input name="name" id="tName" required placeholder="Ej. Mesa 1, Terraza A" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label class="text-xs text-stone-400">Zona</label>
              <input name="zone" id="tZone" value="Salón" placeholder="Salón, Terraza, VIP" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-stone-400">Capacidad (personas) *</label>
              <input name="capacity" id="tCap" type="number" min="1" max="50" value="4" required class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label class="text-xs text-stone-400">Estado inicial</label>
              <select name="status" id="tStatus" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm">
                <option value="disponible">Desocupada / Disponible</option>
                <option value="ocupada">Ocupada</option>
                <option value="reservada">Reservada</option>
                <option value="inactiva">Inactiva</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div class="col-span-2">
              <label class="text-xs text-stone-400">Notas</label>
              <input name="notes" id="tNotes" placeholder="Ventana, silla de bebé..." class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label class="text-xs text-stone-400">Orden</label>
              <input name="sort" id="tSort" type="number" value="0" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeTableModal()" class="px-3 py-2 rounded-lg bg-stone-800 text-xs">Cancelar</button>
            <button class="px-4 py-2 rounded-lg bg-orange-600 text-xs font-semibold text-white">Guardar</button>
          </div>
        </form>
      </div>
    </div>

    <script>
      function filterTables() {
        const z = (document.getElementById("zoneFilter").value || "").toLowerCase();
        const st = (document.getElementById("statusFilter").value || "").toLowerCase();
        document.querySelectorAll(".table-card").forEach((card) => {
          const okZ = !z || card.dataset.zone === z;
          const okSt = !st || card.dataset.status === st;
          card.style.display = okZ && okSt ? "" : "none";
        });
      }

      function refreshTableStats() {
        let avail = 0, occ = 0, res = 0, seats = 0;
        document.querySelectorAll(".table-card").forEach((card) => {
          const st = card.dataset.status;
          const cap = Number(card.dataset.cap || "0");
          if (st === "disponible") { avail++; seats += cap; }
          else if (st === "ocupada") occ++;
          else if (st === "reservada") res++;
        });
        document.getElementById("statAvail").textContent = String(avail);
        document.getElementById("statOccupied").textContent = String(occ);
        document.getElementById("statReserved").textContent = String(res);
        document.getElementById("statSeats").textContent = seats + " puestos libres";
      }

      async function toggleTable(id, btn) {
        btn.disabled = true;
        try {
          const res = await fetch("/admin/tables/" + encodeURIComponent(id) + "/toggle", { method: "POST" });
          const data = await res.json();
          if (!data.ok) return;
          const card = btn.closest(".table-card");
          const isAvail = data.status === "disponible";
          card.dataset.status = data.status;

          const badge = card.querySelector(".status-badge");
          const dot = card.querySelector(".status-dot");
          const text = card.querySelector(".status-text");
          const sel = card.querySelector("select[name='status']");
          if (sel) sel.value = data.status;

          if (isAvail) {
            card.style.cssText = "border-color: rgba(52, 211, 153, 0.35); box-shadow: inset 0 -22px 32px -28px rgba(16, 185, 129, 0.45);";
            badge.className = "status-badge inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-500/40";
            dot.className = "status-dot w-1.5 h-1.5 rounded-full bg-emerald-400";
            text.textContent = "Desocupada / Disponible";
            btn.className = "toggle-btn w-full py-2 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer bg-red-500/15 hover:bg-red-500/25 text-red-200 border-red-500/40";
            btn.textContent = "Marcar como Ocupada";
          } else {
            card.style.cssText = "border-color: rgba(248, 113, 113, 0.35); box-shadow: inset 0 -22px 32px -28px rgba(239, 68, 68, 0.4);";
            badge.className = "status-badge inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border bg-red-500/15 text-red-300 border-red-500/40";
            dot.className = "status-dot w-1.5 h-1.5 rounded-full bg-red-400";
            text.textContent = "Ocupada";
            btn.className = "toggle-btn w-full py-2 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/40";
            btn.textContent = "Marcar como Desocupada / Disponible";
          }
          refreshTableStats();
        } finally {
          btn.disabled = false;
        }
      }

      function openCreateTableModal() {
        document.getElementById("tableModalTitle").textContent = "Agregar mesa";
        document.getElementById("tableForm").action = "/admin/tables";
        document.getElementById("tName").value = "";
        document.getElementById("tZone").value = "Salón";
        document.getElementById("tCap").value = "4";
        document.getElementById("tStatus").value = "disponible";
        document.getElementById("tNotes").value = "";
        document.getElementById("tSort").value = "0";
        const m = document.getElementById("tableModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function openEditTableModal(btn) {
        const t = JSON.parse(btn.dataset.table);
        document.getElementById("tableModalTitle").textContent = "Editar mesa";
        document.getElementById("tableForm").action = "/admin/tables/" + encodeURIComponent(t.id);
        document.getElementById("tName").value = t.name || "";
        document.getElementById("tZone").value = t.zone || "Salón";
        document.getElementById("tCap").value = t.capacity ?? 4;
        document.getElementById("tStatus").value = t.status || "disponible";
        document.getElementById("tNotes").value = t.notes || "";
        document.getElementById("tSort").value = t.sort ?? 0;
        const m = document.getElementById("tableModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function closeTableModal() {
        const m = document.getElementById("tableModal");
        m.classList.add("hidden"); m.classList.remove("flex");
      }

      const QR_BASE_URL = ${JSON.stringify(baseUrl)};
      let activeQrUrl = "";

      function openQrModal(btn) {
        const id = btn.getAttribute("data-qr-id") || "";
        const name = btn.getAttribute("data-qr-name") || "Mesa";
        const zone = btn.getAttribute("data-qr-zone") || "";
        const origin = QR_BASE_URL || window.location.origin;
        activeQrUrl = origin + "/mesa/" + encodeURIComponent(id);

        document.getElementById("qrTableTitle").textContent = name;
        document.getElementById("qrTableZone").textContent = zone ? "Zona: " + zone : "";
        document.getElementById("qrUrlText").textContent = activeQrUrl;
        document.getElementById("qrOpenLink").setAttribute("href", activeQrUrl);

        const box = document.getElementById("qrSvgBox");
        if (window.qrcode) {
          const qr = window.qrcode(0, "M");
          qr.addData(activeQrUrl);
          qr.make();
          box.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 });
          const svg = box.querySelector("svg");
          if (svg) { svg.setAttribute("width", "210"); svg.setAttribute("height", "210"); }
        } else {
          box.textContent = activeQrUrl;
        }

        const m = document.getElementById("qrModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function closeQrModal() {
        const m = document.getElementById("qrModal");
        m.classList.add("hidden"); m.classList.remove("flex");
      }

      function copyQrLink() {
        if (activeQrUrl && navigator.clipboard) {
          navigator.clipboard.writeText(activeQrUrl);
        }
      }
    </script>

    <!-- Modal QR Mesa Imprimible -->
    <div id="qrModal" class="hidden fixed inset-0 bg-black/75 z-50 items-center justify-center p-4">
      <div id="qrModalCard" class="bg-stone-900 border border-stone-700 rounded-2xl max-w-sm w-full p-6 text-center space-y-4">
        <div>
          <div class="text-[11px] font-mono uppercase tracking-widest text-orange-400">${escapeHtml(restaurantName)}</div>
          <h2 id="qrTableTitle" class="text-xl font-bold text-stone-100 mt-1">Mesa</h2>
          <p id="qrTableZone" class="text-xs text-stone-400 mt-0.5"></p>
        </div>

        <div id="qrSvgBox" class="inline-flex items-center justify-center p-3 bg-white rounded-xl mx-auto"></div>

        <div class="space-y-1">
          <div class="text-xs font-semibold text-stone-200">Escanea para ver la carta y pedir desde tu mesa</div>
          <div id="qrUrlText" class="text-[11px] font-mono text-stone-400 break-all"></div>
        </div>

        <div id="qrModalActions" class="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-stone-800">
          <button type="button" onclick="copyQrLink()" class="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-100 cursor-pointer">Copiar enlace</button>
          <a id="qrOpenLink" href="#" target="_blank" class="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-orange-300">Abrir carta ↗</a>
          <button type="button" onclick="window.print()" class="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer">Imprimir QR</button>
          <button type="button" onclick="closeQrModal()" class="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-300 cursor-pointer">Cerrar</button>
        </div>
      </div>
    </div>
  `;
}
