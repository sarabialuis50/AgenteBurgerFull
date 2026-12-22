import { escapeHtml } from "../../public/privacy";
import type { MenuItemRow } from "../../db/menu";

export const MENU_SHEETJS_HEAD = `
  <script src="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"></script>
`;

export function renderMenuView(items: MenuItemRow[], currency: string): string {
  const categories = [...new Set(items.map((i) => i.category))].sort();

  const rowsHtml = items
    .map((item) => {
      const avail = item.available === 1;
      const itemJson = escapeHtml(
        JSON.stringify({
          id: item.id,
          category: item.category,
          name: item.name,
          description: item.description,
          price: item.price,
          available: avail,
          notes: item.notes,
          sort: item.sort,
        }),
      );
      return `<tr class="border-b border-stone-800 menu-row" data-cat="${escapeHtml(item.category.toLowerCase())}" data-search="${escapeHtml(`${item.category} ${item.name} ${item.description} ${item.notes}`.toLowerCase())}">
        <td class="py-3 px-3 text-xs text-stone-300 font-medium">${escapeHtml(item.category)}</td>
        <td class="py-3 px-3">
          <div class="font-medium text-stone-100 text-sm">${escapeHtml(item.name)}</div>
        </td>
        <td class="py-3 px-3 text-xs text-stone-400 max-w-xs">${escapeHtml(item.description)}</td>
        <td class="py-3 px-3 text-sm font-mono text-stone-200 whitespace-nowrap">$${item.price.toLocaleString("es-CO")} ${escapeHtml(currency)}</td>
        <td class="py-3 px-3">
          <button type="button" onclick="toggleAvailability('${escapeHtml(item.id)}', this)"
            class="px-2.5 py-1 rounded-full text-xs font-medium border transition ${
              avail
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                : "bg-red-500/15 text-red-300 border-red-500/40"
            }">
            ${avail ? "Disponible" : "Agotado"}
          </button>
        </td>
        <td class="py-3 px-3 text-xs text-stone-400">${escapeHtml(item.notes)}</td>
        <td class="py-3 px-3 text-right whitespace-nowrap">
          <button type="button" data-item="${itemJson}" onclick="openEditModal(this)" class="text-xs px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 mr-1">Editar</button>
          <form method="POST" action="/admin/menu/${encodeURIComponent(item.id)}/delete" class="inline" onsubmit="return confirm('¿Eliminar este producto?')">
            <button class="text-xs px-2 py-1 rounded bg-orange-600/15 hover:bg-orange-600 border border-orange-500/40 hover:border-orange-500 text-orange-700 hover:text-white font-medium cursor-pointer transition">Eliminar</button>
          </form>
        </td>
      </tr>`;
    })
    .join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div>
        <h1 class="text-2xl font-bold">Menú e Inventario</h1>
        <p class="text-sm text-stone-400">Los productos marcados como Agotado nunca serán ofrecidos por el bot (caché máx. 60s).</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" onclick="openCreateModal()" class="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white">+ Agregar producto</button>
        <a href="/menu" target="_blank" class="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-orange-300 inline-flex items-center gap-1.5">Ver menú ↗</a>
        <button type="button" onclick="downloadTemplate()" class="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200">Descargar plantilla</button>
        <button type="button" onclick="exportMenuExcel()" class="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200">Exportar Excel</button>
        <label class="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white cursor-pointer">
          Importar Excel
          <input type="file" id="excelInput" accept=".xlsx,.xls,.csv" class="hidden" onchange="handleExcelFile(event)" />
        </label>
      </div>
    </div>

    <div class="flex flex-wrap gap-3 mb-4">
      <input id="menuSearch" type="search" oninput="filterMenu()" placeholder="Buscar producto, ingrediente o nota..." class="flex-1 min-w-[220px] bg-stone-900 border border-stone-800 rounded-lg px-3 py-2 text-sm text-stone-100" />
      <select id="catFilter" onchange="filterMenu()" class="bg-stone-900 border border-stone-800 rounded-lg px-3 py-2 text-sm text-stone-100">
        <option value="">Todas las categorías (${items.length})</option>
        ${categories.map((c) => `<option value="${escapeHtml(c.toLowerCase())}">${escapeHtml(c)}</option>`).join("")}
      </select>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-stone-800 text-xs uppercase text-stone-400">
            <th class="py-3 px-3">Categoría</th>
            <th class="py-3 px-3">Producto</th>
            <th class="py-3 px-3">Descripción</th>
            <th class="py-3 px-3">Precio</th>
            <th class="py-3 px-3">Estado</th>
            <th class="py-3 px-3">Notas</th>
            <th class="py-3 px-3 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="7" class="py-8 text-center text-stone-400 text-sm">No hay productos registrados. Agrega uno o importa un Excel.</td></tr>'}
        </tbody>
      </table>
    </div>

    <!-- Modal Crear / Editar -->
    <div id="itemModal" class="hidden fixed inset-0 bg-black/70 z-50 items-center justify-center p-4">
      <div class="bg-stone-900 border border-stone-700 rounded-xl max-w-lg w-full p-5">
        <h2 id="modalTitle" class="text-lg font-bold mb-4">Producto</h2>
        <form id="itemForm" method="POST" action="/admin/menu" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-stone-400">Categoría *</label>
              <input name="category" id="fCat" required class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label class="text-xs text-stone-400">Precio (${escapeHtml(currency)}) *</label>
              <input name="price" id="fPrice" type="number" min="0" required class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label class="text-xs text-stone-400">Nombre del producto *</label>
            <input name="name" id="fName" required class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="text-xs text-stone-400">Descripción</label>
            <textarea name="description" id="fDesc" rows="2" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm"></textarea>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-stone-400">Notas / Alérgenos</label>
              <input name="notes" id="fNotes" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label class="text-xs text-stone-400">Orden</label>
              <input name="sort" id="fSort" type="number" value="0" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" name="available" id="fAvail" value="1" checked />
            <span>Disponible para ofrecer al cliente</span>
          </label>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeItemModal()" class="px-3 py-2 rounded-lg bg-stone-800 text-xs">Cancelar</button>
            <button class="px-4 py-2 rounded-lg bg-orange-600 text-xs font-semibold text-white">Guardar</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal Vista Previa Importación Excel -->
    <div id="importModal" class="hidden fixed inset-0 bg-black/75 z-50 items-center justify-center p-4">
      <div class="bg-stone-900 border border-stone-700 rounded-xl max-w-3xl w-full p-5 max-h-[90vh] overflow-y-auto">
        <h2 class="text-lg font-bold mb-1">Vista previa de importación Excel</h2>
        <p id="importSummary" class="text-sm text-stone-400 mb-3"></p>
        <div id="importErrors" class="hidden mb-3 p-3 rounded-lg bg-red-950/60 border border-red-700/50 text-xs text-red-200"></div>
        <div class="overflow-x-auto border border-stone-800 rounded-lg mb-4">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950 text-stone-400">
              <tr>
                <th class="p-2">Categoría</th>
                <th class="p-2">Producto</th>
                <th class="p-2">Descripción</th>
                <th class="p-2">Precio</th>
                <th class="p-2">Disponible</th>
                <th class="p-2">Notas</th>
              </tr>
            </thead>
            <tbody id="importPreviewBody"></tbody>
          </table>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-4 text-sm">
            <label class="flex items-center gap-1.5"><input type="radio" name="importMode" value="upsert" checked /> Agregar / actualizar por nombre</label>
            <label class="flex items-center gap-1.5"><input type="radio" name="importMode" value="replace" /> Reemplazar todo el menú</label>
          </div>
          <div class="flex gap-2">
            <button type="button" onclick="closeImportModal()" class="px-3 py-2 rounded-lg bg-stone-800 text-xs">Cancelar</button>
            <button type="button" id="confirmImportBtn" onclick="confirmExcelImport()" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white">Confirmar importación</button>
          </div>
        </div>
      </div>
    </div>

    <script>
      const CURRENT_MENU = ${JSON.stringify(
        items.map((i) => ({
          categoria: i.category,
          producto: i.name,
          descripcion: i.description,
          precio: i.price,
          disponible: i.available === 1,
          notas: i.notes,
        })),
      )};
      let pendingImportRows = [];

      function filterMenu() {
        const q = (document.getElementById("menuSearch").value || "").toLowerCase().trim();
        const cat = (document.getElementById("catFilter").value || "").toLowerCase();
        document.querySelectorAll(".menu-row").forEach((tr) => {
          const okCat = !cat || tr.dataset.cat === cat;
          const okQ = !q || tr.dataset.search.includes(q);
          tr.style.display = okCat && okQ ? "" : "none";
        });
      }

      async function toggleAvailability(id, btn) {
        btn.disabled = true;
        try {
          const r = await fetch("/admin/menu/" + encodeURIComponent(id) + "/toggle", { method: "POST" });
          const data = await r.json();
          if (data.ok) {
            const avail = data.available === 1;
            btn.textContent = avail ? "Disponible" : "Agotado";
            btn.className = "px-2.5 py-1 rounded-full text-xs font-medium border transition " +
              (avail ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : "bg-red-500/15 text-red-300 border-red-500/40");
          }
        } finally {
          btn.disabled = false;
        }
      }

      function openCreateModal() {
        document.getElementById("modalTitle").textContent = "Agregar producto";
        document.getElementById("itemForm").action = "/admin/menu";
        document.getElementById("fCat").value = "";
        document.getElementById("fName").value = "";
        document.getElementById("fDesc").value = "";
        document.getElementById("fPrice").value = "";
        document.getElementById("fNotes").value = "";
        document.getElementById("fSort").value = "0";
        document.getElementById("fAvail").checked = true;
        const m = document.getElementById("itemModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function openEditModal(btn) {
        const item = JSON.parse(btn.dataset.item);
        document.getElementById("modalTitle").textContent = "Editar producto";
        document.getElementById("itemForm").action = "/admin/menu/" + encodeURIComponent(item.id);
        document.getElementById("fCat").value = item.category || "";
        document.getElementById("fName").value = item.name || "";
        document.getElementById("fDesc").value = item.description || "";
        document.getElementById("fPrice").value = item.price ?? 0;
        document.getElementById("fNotes").value = item.notes || "";
        document.getElementById("fSort").value = item.sort ?? 0;
        document.getElementById("fAvail").checked = Boolean(item.available);
        const m = document.getElementById("itemModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function closeItemModal() {
        const m = document.getElementById("itemModal");
        m.classList.add("hidden"); m.classList.remove("flex");
      }

      function downloadTemplate() {
        const rows = [
          { categoria: "Hamburguesas", producto: "Burger Clásica", descripcion: "Carne 150g, cheddar, salsa de la casa", precio: 24000, disponible: true, notas: "Contiene gluten" },
          { categoria: "Bebidas", producto: "Limonada de Coco", descripcion: "Natural 400ml", precio: 10000, disponible: true, notas: "" }
        ];
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Menu");
        XLSX.writeFile(wb, "plantilla-menu.xlsx");
      }

      function exportMenuExcel() {
        const ws = XLSX.utils.json_to_sheet(CURRENT_MENU);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Menu");
        XLSX.writeFile(wb, "menu-restaurante.xlsx");
      }

      function handleExcelFile(ev) {
        const file = ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function(e) {
          const wb = XLSX.read(e.target.result, { type: "array" });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
          pendingImportRows = rawRows;
          showImportPreview(rawRows);
        };
        reader.readAsArrayBuffer(file);
        ev.target.value = "";
      }

      function showImportPreview(rows) {
        const errs = [];
        const tbody = document.getElementById("importPreviewBody");
        tbody.innerHTML = "";
        rows.forEach((r, idx) => {
          const rowNum = idx + 2;
          const producto = String(r.producto ?? r.Producto ?? r.name ?? "").trim();
          const precio = Number(r.precio ?? r.Precio ?? r.price);
          const dispRaw = String(r.disponible ?? r.Disponible ?? "TRUE").trim().toLowerCase();
          const dispValid = ["true","false","1","0","si","sí","no","yes",""].includes(dispRaw);
          if (!producto) errs.push("Fila " + rowNum + ": falta nombre de producto.");
          if (!Number.isFinite(precio) || precio < 0) errs.push("Fila " + rowNum + ": precio inválido.");
          if (!dispValid) errs.push("Fila " + rowNum + ": disponible inválido (usa TRUE/FALSE).");
          if (idx < 10) {
            const tr = document.createElement("tr");
            tr.className = "border-t border-stone-800";
            [
              r.categoria ?? r.Categoria ?? "General",
              producto || "(sin nombre)",
              r.descripcion ?? r.Descripcion ?? "",
              Number.isFinite(precio) ? precio : "?",
              dispRaw || "true",
              r.notas ?? r.Notas ?? ""
            ].forEach((val) => {
              const td = document.createElement("td");
              td.className = "p-2";
              td.textContent = String(val);
              tr.appendChild(td);
            });
            tbody.appendChild(tr);
          }
        });

        document.getElementById("importSummary").textContent =
          "Se detectaron " + rows.length + " filas (mostrando primeras " + Math.min(10, rows.length) + ").";
        const errBox = document.getElementById("importErrors");
        if (errs.length > 0) {
          errBox.classList.remove("hidden");
          errBox.innerHTML = errs.slice(0, 15).map((e) => "<div>• " + e.replace(/</g, "&lt;") + "</div>").join("");
          document.getElementById("confirmImportBtn").disabled = true;
          document.getElementById("confirmImportBtn").classList.add("opacity-50");
        } else {
          errBox.classList.add("hidden");
          errBox.innerHTML = "";
          document.getElementById("confirmImportBtn").disabled = false;
          document.getElementById("confirmImportBtn").classList.remove("opacity-50");
        }
        const m = document.getElementById("importModal");
        m.classList.remove("hidden"); m.classList.add("flex");
      }

      function closeImportModal() {
        const m = document.getElementById("importModal");
        m.classList.add("hidden"); m.classList.remove("flex");
      }

      async function confirmExcelImport() {
        const mode = document.querySelector('input[name="importMode"]:checked').value;
        const btn = document.getElementById("confirmImportBtn");
        btn.disabled = true;
        btn.textContent = "Importando...";
        try {
          const res = await fetch("/admin/menu/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode, rows: pendingImportRows })
          });
          const data = await res.json();
          if (!res.ok) {
            alert(data.error || "Error al importar");
          } else {
            window.location.reload();
          }
        } finally {
          btn.disabled = false;
          btn.textContent = "Confirmar importación";
        }
      }
    </script>
  `;
}
