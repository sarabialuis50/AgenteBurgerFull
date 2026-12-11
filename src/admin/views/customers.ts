import { escapeHtml } from "../../public/privacy";
import type { CustomerRow, CustomerStats } from "../../db/customers";

export const CUSTOMERS_SHEETJS_HEAD = `
  <script src="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"></script>
`;

export interface CustomersViewOptions {
  msg?: string;
  error?: string;
}

const STATUS_BADGE: Record<string, string> = {
  nuevo: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  antiguo: "bg-amber-500/15 text-amber-300 border-amber-500/40",
};

const STATUS_LABEL: Record<string, string> = {
  nuevo: "Nuevo",
  antiguo: "Antiguo",
};

function fmtDate(ms: number | null): string {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleDateString("es-CO", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function fmtMoney(value: number): string {
  return `$${Math.round(Number(value) || 0).toLocaleString("es-CO")}`;
}

export function renderCustomersView(
  rows: CustomerRow[],
  stats: CustomerStats,
  opts: CustomersViewOptions = {},
): string {
  const rowsHtml = rows
    .map((c) => {
      const status = c.status === "antiguo" ? "antiguo" : "nuevo";
      const badge = STATUS_BADGE[status];
      const initial = escapeHtml((c.name || "?").trim().charAt(0).toUpperCase() || "?");
      const search = [c.name, c.phone, c.address, c.notes, status].join(" ").toLowerCase();
      const editPayload = escapeHtml(
        JSON.stringify({
          id: c.id,
          name: c.name,
          phone: c.phone,
          address: c.address,
          status,
          notes: c.notes,
        }),
      );

      return `<tr class="customer-row border-b border-stone-800 hover:bg-stone-950/40 transition" data-search="${escapeHtml(search)}" data-status="${status}">
        <td class="py-3 px-3">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-300 flex items-center justify-center text-xs font-bold shrink-0">${initial}</div>
            <div class="min-w-0">
              <div class="font-medium text-stone-100 text-sm truncate">${escapeHtml(c.name)}</div>
              <div class="text-[11px] text-stone-500">Desde ${fmtDate(c.created_at)}</div>
            </div>
          </div>
        </td>
        <td class="py-3 px-3 text-xs text-stone-200 font-mono whitespace-nowrap">${c.phone ? escapeHtml(c.phone) : '<span class="text-stone-500">—</span>'}</td>
        <td class="py-3 px-3 text-xs text-stone-400 max-w-[300px] truncate" title="${escapeHtml(c.address)}">${c.address ? escapeHtml(c.address) : '<span class="text-stone-600">Sin dirección</span>'}</td>
        <td class="py-3 px-3">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badge}">${STATUS_LABEL[status]}</span>
        </td>
        <td class="py-3 px-3 text-xs text-stone-300 whitespace-nowrap">
          <div class="font-semibold text-stone-100">${c.orders_count} pedido${c.orders_count === 1 ? "" : "s"}</div>
          <div class="text-[11px] text-stone-500">${fmtMoney(c.total_spent)}</div>
        </td>
        <td class="py-3 px-3 text-xs text-stone-400 whitespace-nowrap">${fmtDate(c.last_order_at)}</td>
        <td class="py-3 px-2 text-right whitespace-nowrap">
          <button type="button" data-customer="${editPayload}" data-delete-url="/admin/customers/${encodeURIComponent(c.id)}/delete" onclick="openCustomerActionsMenu(event, this)" onmouseleave="scheduleCloseCustomerActionsMenu()" title="Acciones del cliente" aria-label="Acciones del cliente"
            class="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-stone-800/80 hover:bg-stone-700 border border-stone-700/70 text-stone-300 hover:text-stone-100 transition cursor-pointer">
            <i data-lucide="ellipsis" class="w-4 h-4"></i>
          </button>
        </td>
      </tr>`;
    })
    .join("");

  const banner = opts.error
    ? `<div class="mb-4 p-3 rounded-lg bg-red-950/60 border border-red-700/50 text-xs text-red-200">${escapeHtml(opts.error)}</div>`
    : opts.msg
      ? `<div class="mb-4 p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/50 text-xs text-emerald-200">${escapeHtml(opts.msg)}</div>`
      : "";

  const exportPayload = JSON.stringify(
    rows.map((c) => ({
      nombre: c.name,
      telefono: c.phone,
      direccion: c.address,
      estado: c.status,
      notas: c.notes,
      pedidos: c.orders_count,
      total_gastado: c.total_spent,
      ultima_compra: c.last_order_at ? new Date(c.last_order_at).toLocaleDateString("es-CO") : "",
      creado: new Date(c.created_at).toLocaleDateString("es-CO"),
    })),
  ).replace(/</g, "\\u003c");

  return `
    ${banner}
    <div class="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div>
        <h1 class="text-2xl font-bold">Base de clientes</h1>
        <p class="text-sm text-stone-400">Gestiona tu base de clientes y analiza sus compras. El agente registra automáticamente a cada cliente nuevo que compra.</p>
      </div>
      <div class="flex flex-wrap gap-2 shrink-0">
        <label class="px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 hover:border-stone-600 text-xs font-semibold text-stone-200 cursor-pointer inline-flex items-center gap-1.5 transition">
          <i data-lucide="upload" class="w-3.5 h-3.5"></i>
          Importar
          <input type="file" id="customersExcelInput" accept=".xlsx,.xls,.csv" class="hidden" onchange="handleCustomersImport(event)" />
        </label>
        <button type="button" onclick="exportCustomersExcel()" class="px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 hover:border-stone-600 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 transition cursor-pointer">
          <i data-lucide="download" class="w-3.5 h-3.5"></i>
          Exportar
        </button>
        <button type="button" onclick="openCustomerCreateModal()" class="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition cursor-pointer">
          <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
          Nuevo cliente
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4 relative overflow-hidden">
        <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-400">Total clientes</div>
        <div class="text-3xl font-bold mt-1">${stats.total}</div>
        <div class="text-[11px] text-stone-500 mt-1">${stats.conPedidos} con pedidos registrados</div>
        <i data-lucide="users-round" class="w-9 h-9 absolute right-3 top-3 text-stone-700/70"></i>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4 relative overflow-hidden">
        <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-400">Nuevos este mes</div>
        <div class="text-3xl font-bold mt-1 text-emerald-300">${stats.nuevosMes}</div>
        <div class="text-[11px] text-stone-500 mt-1">Clientes registrados este mes</div>
        <i data-lucide="user-plus" class="w-9 h-9 absolute right-3 top-3 text-emerald-900/70"></i>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4 relative overflow-hidden">
        <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-400">Clientes antiguos</div>
        <div class="text-3xl font-bold mt-1 text-amber-300">${stats.antiguos}</div>
        <div class="text-[11px] text-stone-500 mt-1">Clientes recurrentes (2+ pedidos)</div>
        <i data-lucide="repeat" class="w-9 h-9 absolute right-3 top-3 text-amber-900/70"></i>
      </div>
      <div class="bg-stone-900 border border-stone-800 rounded-xl p-4 relative overflow-hidden">
        <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-400">Ventas registradas</div>
        <div class="text-2xl font-bold mt-1">${fmtMoney(stats.totalSpent)}</div>
        <div class="text-[11px] text-stone-500 mt-1">${stats.totalOrders} pedido${stats.totalOrders === 1 ? "" : "s"} asociados</div>
        <i data-lucide="wallet" class="w-9 h-9 absolute right-3 top-3 text-stone-700/70"></i>
      </div>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl p-4">
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <div class="relative flex-1 min-w-[220px]">
          <i data-lucide="search" class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"></i>
          <input id="customerSearch" type="search" oninput="applyCustomerFilters(true)" placeholder="Buscar por nombre, teléfono o dirección..." class="w-full bg-stone-950 border border-stone-800 rounded-lg pl-9 pr-3 py-2 text-sm text-stone-100" />
        </div>
        <select id="customerStatusFilter" onchange="applyCustomerFilters(true)" class="bg-stone-950 border border-stone-800 rounded-lg px-3 py-2 text-sm text-stone-100">
          <option value="all">Todos los estados (${rows.length})</option>
          <option value="nuevo">Nuevos</option>
          <option value="antiguo">Antiguos</option>
        </select>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-stone-800 text-[11px] uppercase text-stone-400">
              <th class="py-2.5 px-3">Cliente</th>
              <th class="py-2.5 px-3">WhatsApp</th>
              <th class="py-2.5 px-3">Dirección</th>
              <th class="py-2.5 px-3">Estado</th>
              <th class="py-2.5 px-3">Pedidos</th>
              <th class="py-2.5 px-3">Última compra</th>
              <th class="py-2.5 px-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="7" class="py-10 text-center text-stone-400 text-sm">Aún no hay clientes registrados. Agrega uno manualmente o importa tu lista.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 pt-3 mt-1 border-t border-stone-800/70">
        <div id="customersCountLabel" class="text-[11px] text-stone-400">Mostrando ${rows.length} - ${rows.length} de ${rows.length} clientes</div>
        <div class="flex items-center gap-2">
          <button type="button" id="customersPrevBtn" onclick="changeCustomerPage(-1)" class="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-300 disabled:opacity-40 cursor-pointer">Anterior</button>
          <span id="customersPageLabel" class="text-[11px] font-mono text-stone-400">1 / 1</span>
          <button type="button" id="customersNextBtn" onclick="changeCustomerPage(1)" class="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-300 disabled:opacity-40 cursor-pointer">Siguiente</button>
        </div>
      </div>
    </div>

    <!-- Modal Crear / Editar -->
    <div id="customerModal" class="hidden fixed inset-0 bg-black/70 z-50 items-center justify-center p-4">
      <div class="bg-stone-900 border border-stone-700 rounded-xl max-w-lg w-full p-5">
        <h2 id="customerModalTitle" class="text-lg font-bold mb-4">Nuevo cliente</h2>
        <form id="customerForm" method="POST" action="/admin/customers" class="space-y-3">
          <div>
            <label class="text-xs text-stone-400">Nombre completo *</label>
            <input name="name" id="cName" required maxlength="120" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-stone-400">Teléfono / WhatsApp</label>
              <input name="phone" id="cPhone" inputmode="tel" maxlength="24" placeholder="300 123 4567" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label class="text-xs text-stone-400">Estado</label>
              <select name="status" id="cStatus" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm">
                <option value="nuevo">Nuevo</option>
                <option value="antiguo">Antiguo</option>
              </select>
            </div>
          </div>
          <div>
            <label class="text-xs text-stone-400">Dirección de entrega</label>
            <input name="address" id="cAddress" maxlength="200" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="text-xs text-stone-400">Notas</label>
            <textarea name="notes" id="cNotes" rows="2" maxlength="500" placeholder="Preferencias, alérgenos, referencias de entrega..." class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeCustomerModal()" class="px-3 py-2 rounded-lg bg-stone-800 text-xs cursor-pointer">Cancelar</button>
            <button class="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer">Guardar cliente</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal Vista Previa Importación -->
    <div id="customersImportModal" class="hidden fixed inset-0 bg-black/75 z-50 items-center justify-center p-4">
      <div class="bg-stone-900 border border-stone-700 rounded-xl max-w-3xl w-full p-5 max-h-[90vh] overflow-y-auto">
        <div class="flex items-start justify-between gap-3 mb-2">
          <h2 class="text-lg font-bold">Vista previa de importación</h2>
          <button type="button" onclick="downloadCustomersTemplate()" class="text-[11px] text-orange-400 hover:text-orange-300 underline cursor-pointer">Descargar plantilla</button>
        </div>
        <p id="customersImportSummary" class="text-sm text-stone-400 mb-3"></p>
        <div id="customersImportErrors" class="hidden mb-3 p-3 rounded-lg bg-red-950/60 border border-red-700/50 text-xs text-red-200"></div>
        <div class="overflow-x-auto border border-stone-800 rounded-lg mb-4">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950 text-stone-400">
              <tr>
                <th class="p-2">Nombre</th>
                <th class="p-2">Teléfono</th>
                <th class="p-2">Dirección</th>
                <th class="p-2">Estado</th>
                <th class="p-2">Notas</th>
              </tr>
            </thead>
            <tbody id="customersImportPreviewBody"></tbody>
          </table>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <label class="flex items-center gap-1.5 text-sm"><input type="checkbox" id="customersImportReplace" /> Reemplazar toda la base de clientes</label>
          <div class="flex gap-2">
            <button type="button" onclick="closeCustomersImportModal()" class="px-3 py-2 rounded-lg bg-stone-800 text-xs cursor-pointer">Cancelar</button>
            <button type="button" id="customersConfirmImportBtn" onclick="confirmCustomersImport()" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer">Confirmar importación</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Menú flotante de acciones del cliente -->
    <div id="customerActionsMenu" class="hidden fixed z-50 bg-stone-900 border border-stone-700 rounded-lg shadow-2xl p-1 flex items-center gap-1">
      <button type="button" onclick="editActiveCustomer()" title="Editar cliente" aria-label="Editar cliente"
        class="w-8 h-8 inline-flex items-center justify-center rounded-md text-stone-200 hover:bg-stone-700 transition cursor-pointer">
        <i data-lucide="pencil" class="w-4 h-4"></i>
      </button>
      <form id="customerMenuDeleteForm" method="POST" action="" class="inline" onsubmit="return confirm('¿Eliminar este cliente? También se borrarán sus mensajes y se anonimizarán sus datos en pedidos, reservas y conversaciones.')">
        <button type="submit" title="Eliminar cliente" aria-label="Eliminar cliente"
          class="w-8 h-8 inline-flex items-center justify-center rounded-md text-red-300 hover:bg-red-900/60 hover:text-red-200 transition cursor-pointer">
          <i data-lucide="trash-2" class="w-4 h-4"></i>
        </button>
      </form>
    </div>

    <script>
      const CUSTOMERS_EXPORT = ${exportPayload};
      let pendingCustomersImportRows = [];
      let customerPage = 1;
      const CUSTOMERS_PAGE_SIZE = 10;

      function normCustomerText(s) {
        return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
      }

      function filteredCustomerRows() {
        const q = normCustomerText(document.getElementById("customerSearch").value || "").trim();
        const status = document.getElementById("customerStatusFilter").value || "all";
        return Array.prototype.slice.call(document.querySelectorAll(".customer-row")).filter(function (tr) {
          const okStatus = status === "all" || tr.dataset.status === status;
          const okQuery = !q || normCustomerText(tr.dataset.search || "").includes(q);
          return okStatus && okQuery;
        });
      }

      function applyCustomerFilters(resetPage) {
        if (resetPage) customerPage = 1;
        const rows = filteredCustomerRows();
        const total = rows.length;
        const totalPages = Math.max(1, Math.ceil(total / CUSTOMERS_PAGE_SIZE));
        if (customerPage > totalPages) customerPage = totalPages;
        if (customerPage < 1) customerPage = 1;
        const start = (customerPage - 1) * CUSTOMERS_PAGE_SIZE;
        const end = start + CUSTOMERS_PAGE_SIZE;

        document.querySelectorAll(".customer-row").forEach(function (tr) { tr.style.display = "none"; });
        rows.slice(start, end).forEach(function (tr) { tr.style.display = ""; });

        const label = document.getElementById("customersCountLabel");
        if (label) {
          label.textContent = total === 0
            ? "Mostrando 0 - 0 de 0 clientes"
            : "Mostrando " + (start + 1) + " - " + Math.min(end, total) + " de " + total + " clientes";
        }
        const pageLabel = document.getElementById("customersPageLabel");
        if (pageLabel) pageLabel.textContent = customerPage + " / " + totalPages;
        const prev = document.getElementById("customersPrevBtn");
        const next = document.getElementById("customersNextBtn");
        if (prev) prev.disabled = customerPage <= 1;
        if (next) next.disabled = customerPage >= totalPages;
      }

      function changeCustomerPage(delta) {
        customerPage += delta;
        applyCustomerFilters(false);
      }

      const customerMenuEl = document.getElementById("customerActionsMenu");
      let activeCustomer = null;

      function fillCustomerModalForm(c) {
        document.getElementById("customerModalTitle").textContent = "Editar cliente";
        document.getElementById("customerForm").action = "/admin/customers/" + encodeURIComponent(c.id);
        document.getElementById("cName").value = c.name || "";
        document.getElementById("cPhone").value = c.phone || "";
        document.getElementById("cAddress").value = c.address || "";
        document.getElementById("cStatus").value = c.status === "antiguo" ? "antiguo" : "nuevo";
        document.getElementById("cNotes").value = c.notes || "";
        const m = document.getElementById("customerModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function openCustomerCreateModal() {
        document.getElementById("customerModalTitle").textContent = "Nuevo cliente";
        document.getElementById("customerForm").action = "/admin/customers";
        document.getElementById("cName").value = "";
        document.getElementById("cPhone").value = "";
        document.getElementById("cAddress").value = "";
        document.getElementById("cStatus").value = "nuevo";
        document.getElementById("cNotes").value = "";
        const m = document.getElementById("customerModal");
        m.classList.remove("hidden"); m.classList.add("flex");
        document.getElementById("cName").focus();
      }

      let customerMenuHideTimer = null;

      function cancelCloseCustomerActionsMenu() {
        if (customerMenuHideTimer !== null) {
          clearTimeout(customerMenuHideTimer);
          customerMenuHideTimer = null;
        }
      }

      function scheduleCloseCustomerActionsMenu() {
        cancelCloseCustomerActionsMenu();
        customerMenuHideTimer = setTimeout(function () {
          customerMenuHideTimer = null;
          closeCustomerActionsMenu();
        }, 180);
      }

      function openCustomerActionsMenu(ev, btn) {
        ev.stopPropagation();
        cancelCloseCustomerActionsMenu();
        activeCustomer = JSON.parse(btn.dataset.customer);
        document.getElementById("customerMenuDeleteForm").action = btn.dataset.deleteUrl;

        const menu = customerMenuEl;
        menu.classList.remove("hidden");
        const rect = btn.getBoundingClientRect();
        const mw = menu.offsetWidth;
        const mh = menu.offsetHeight;
        const gap = 8;
        let left = rect.right - mw;
        // Por defecto el menú se abre hacia arriba; si no hay espacio, cae hacia abajo.
        let top = rect.top - mh - gap;
        if (top < 8) top = rect.bottom + gap;
        if (left + mw > window.innerWidth - 8) left = window.innerWidth - mw - 8;
        if (left < 8) left = 8;
        menu.style.left = Math.max(8, left) + "px";
        menu.style.top = Math.max(8, top) + "px";
        if (window.lucide) lucide.createIcons();
      }

      function closeCustomerActionsMenu() {
        cancelCloseCustomerActionsMenu();
        if (customerMenuEl) customerMenuEl.classList.add("hidden");
      }

      function editActiveCustomer() {
        if (!activeCustomer) return;
        const c = activeCustomer;
        closeCustomerActionsMenu();
        fillCustomerModalForm(c);
        document.getElementById("cName").focus();
      }

      function closeCustomerModal() {
        const m = document.getElementById("customerModal");
        m.classList.add("hidden"); m.classList.remove("flex");
      }

      document.addEventListener("click", function (e) {
        if (customerMenuEl && !customerMenuEl.classList.contains("hidden") && !customerMenuEl.contains(e.target)) {
          closeCustomerActionsMenu();
        }
      });
      if (customerMenuEl) {
        customerMenuEl.addEventListener("mouseenter", cancelCloseCustomerActionsMenu);
        customerMenuEl.addEventListener("mouseleave", scheduleCloseCustomerActionsMenu);
      }
      window.addEventListener("resize", closeCustomerActionsMenu);
      document.addEventListener("scroll", closeCustomerActionsMenu, true);

      function downloadCustomersTemplate() {
        const rows = [
          { nombre: "María Gómez", telefono: "3001234567", direccion: "Cra 15 #80-20", estado: "nuevo", notas: "Sin cebolla" },
          { nombre: "Carlos Pérez", telefono: "3109876543", direccion: "Calle 45 #12-08", estado: "antiguo", notas: "" }
        ];
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Clientes");
        XLSX.writeFile(wb, "plantilla-clientes.xlsx");
      }

      function exportCustomersExcel() {
        if (!CUSTOMERS_EXPORT.length) {
          alert("No hay clientes para exportar.");
          return;
        }
        const ws = XLSX.utils.json_to_sheet(CUSTOMERS_EXPORT);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Clientes");
        XLSX.writeFile(wb, "clientes.xlsx");
      }

      function handleCustomersImport(ev) {
        const file = ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (e) {
          const wb = XLSX.read(e.target.result, { type: "array" });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
          pendingCustomersImportRows = rawRows;
          showCustomersImportPreview(rawRows);
        };
        reader.readAsArrayBuffer(file);
        ev.target.value = "";
      }

      function pickCustomerField(row, keys) {
        for (let i = 0; i < keys.length; i++) {
          const direct = row[keys[i]];
          if (direct !== undefined && direct !== null && String(direct).trim() !== "") return direct;
        }
        const lowerMap = {};
        Object.keys(row).forEach(function (k) { lowerMap[normCustomerText(k)] = row[k]; });
        for (let i = 0; i < keys.length; i++) {
          const v = lowerMap[normCustomerText(keys[i])];
          if (v !== undefined && v !== null && String(v).trim() !== "") return v;
        }
        return "";
      }

      function showCustomersImportPreview(rows) {
        const errs = [];
        const tbody = document.getElementById("customersImportPreviewBody");
        tbody.innerHTML = "";
        rows.forEach(function (r, idx) {
          const rowNum = idx + 2;
          const nombre = String(pickCustomerField(r, ["nombre", "name", "cliente"])).trim();
          const telefono = String(pickCustomerField(r, ["telefono", "teléfono", "phone", "whatsapp", "celular"])).trim();
          const direccion = String(pickCustomerField(r, ["direccion", "dirección", "address", "domicilio"])).trim();
          const rawEstado = normCustomerText(pickCustomerField(r, ["estado", "status"])).trim();
          const notas = String(pickCustomerField(r, ["notas", "notes"])).trim();
          const estado = rawEstado || "nuevo";
          const digits = telefono.replace(/\\D/g, "");
          if (!nombre) errs.push("Fila " + rowNum + ": falta el nombre del cliente.");
          if (telefono && (digits.length < 7 || digits.length > 15)) errs.push("Fila " + rowNum + ": teléfono inválido.");
          if (estado !== "nuevo" && estado !== "antiguo") errs.push("Fila " + rowNum + ": estado inválido (usa nuevo o antiguo).");
          if (idx < 10) {
            const tr = document.createElement("tr");
            tr.className = "border-t border-stone-800";
            [nombre || "(sin nombre)", telefono, direccion, estado, notas].forEach(function (val) {
              const td = document.createElement("td");
              td.className = "p-2";
              td.textContent = String(val);
              tr.appendChild(td);
            });
            tbody.appendChild(tr);
          }
        });

        document.getElementById("customersImportSummary").textContent =
          "Se detectaron " + rows.length + " filas (mostrando primeras " + Math.min(10, rows.length) + ").";
        const errBox = document.getElementById("customersImportErrors");
        const confirmBtn = document.getElementById("customersConfirmImportBtn");
        if (errs.length > 0) {
          errBox.classList.remove("hidden");
          errBox.innerHTML = errs.slice(0, 15).map(function (e) { return "<div>• " + e.replace(/</g, "&lt;") + "</div>"; }).join("");
          confirmBtn.disabled = true;
          confirmBtn.classList.add("opacity-50");
        } else {
          errBox.classList.add("hidden");
          errBox.innerHTML = "";
          confirmBtn.disabled = false;
          confirmBtn.classList.remove("opacity-50");
        }
        const m = document.getElementById("customersImportModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function closeCustomersImportModal() {
        const m = document.getElementById("customersImportModal");
        m.classList.add("hidden"); m.classList.remove("flex");
      }

      async function confirmCustomersImport() {
        const mode = document.getElementById("customersImportReplace").checked ? "replace" : "upsert";
        if (mode === "replace" && !confirm("Esto eliminará TODA la base de clientes actual y la reemplazará por el archivo. ¿Continuar?")) return;
        const btn = document.getElementById("customersConfirmImportBtn");
        btn.disabled = true;
        btn.textContent = "Importando...";
        try {
          const normalized = pendingCustomersImportRows.map(function (r) {
            return {
              nombre: pickCustomerField(r, ["nombre", "name", "cliente"]),
              telefono: pickCustomerField(r, ["telefono", "teléfono", "phone", "whatsapp", "celular"]),
              direccion: pickCustomerField(r, ["direccion", "dirección", "address", "domicilio"]),
              estado: pickCustomerField(r, ["estado", "status"]),
              notas: pickCustomerField(r, ["notas", "notes"])
            };
          });
          const res = await fetch("/admin/customers/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: mode, rows: normalized })
          });
          const data = await res.json();
          if (!res.ok) {
            alert(data.error || "Error al importar clientes");
          } else {
            window.location.href = "/admin/customers?msg=" + encodeURIComponent(
              "Importación completada: " + data.inserted + " nuevos, " + data.updated + " actualizados."
            );
          }
        } finally {
          btn.disabled = false;
          btn.textContent = "Confirmar importación";
        }
      }

      applyCustomerFilters(false);
    </script>
  `;
}
