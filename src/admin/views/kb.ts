import { escapeHtml } from "../../public/privacy";
import type { KbDocumentRow } from "../../db/kb";

export function renderKbView(docs: KbDocumentRow[], message?: string): string {
  const totalChunks = docs.reduce((sum, d) => sum + (d.chunk_count || 0), 0);

  const rowsHtml = docs
    .map(
      (d) => `<div class="p-4 border-b border-stone-800 last:border-0 flex items-start justify-between gap-4 hover:bg-stone-800/30 transition">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2.5 flex-wrap">
            <span class="font-semibold text-sm text-stone-100">${escapeHtml(d.title)}</span>
            <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-stone-800 text-stone-300 border border-stone-700">${d.chunk_count} fragmentos</span>
          </div>
          <div class="text-xs text-stone-500 mt-0.5">Actualizado ${new Date(d.updated_at).toLocaleString("es-CO")}</div>
          <p class="text-xs text-stone-300 mt-2 whitespace-pre-wrap leading-relaxed">${escapeHtml(d.content.slice(0, 280))}${d.content.length > 280 ? "..." : ""}</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <a href="/admin/kb/${encodeURIComponent(d.id)}/edit" class="text-xs px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700">Editar</a>
          <form method="POST" action="/admin/kb/${encodeURIComponent(d.id)}/delete" onsubmit="return confirm('¿Eliminar este documento de la base de conocimiento?')">
            <button class="text-xs px-2.5 py-1.5 rounded-lg bg-red-900/40 hover:bg-red-800/60 text-red-200 border border-red-800/50 cursor-pointer">Eliminar</button>
          </form>
        </div>
      </div>`,
    )
    .join("");

  return `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div>
        <h1 class="text-2xl font-bold flex items-center gap-2">
          <i data-lucide="library" class="w-5 h-5 text-orange-400"></i>
          <span>Conocimiento del bot</span>
        </h1>
        <p class="text-sm text-stone-400 mt-1">Lo que tu bot sabe del restaurante. Cada documento se indexa al guardar y el bot lo usa de inmediato.</p>
      </div>
      <a href="/admin/kb/new" class="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition">
        <span>+ Nuevo documento</span>
      </a>
    </div>

    ${message ? `<div class="mb-5 p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/50 text-xs text-emerald-200">${escapeHtml(message)}</div>` : ""}

    <div class="bg-stone-900 border border-stone-800 rounded-xl p-5 mb-5">
      <h2 class="text-sm font-semibold text-stone-100 mb-2">¿Qué es esto y para qué sirve?</h2>
      <p class="text-xs text-stone-300 leading-relaxed">
        La base de conocimiento es <strong class="text-stone-100">el cerebro y la memoria de tu restaurante</strong>:
        políticas, alérgenos, zonas y tarifas de domicilio, parqueadero, celebraciones, promociones y preguntas frecuentes.
        El bot consulta esta información antes de responder para darte respuestas precisas (el menú y las mesas se consultan aparte desde sus propias secciones).
      </p>
      <p class="text-xs text-stone-400 mt-2">
        Crea tantos documentos separados como necesites haciendo clic en <a href="/admin/kb/new" class="text-orange-400 font-semibold hover:underline">+ Nuevo documento</a>.
      </p>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl overflow-hidden mb-5">
      ${
        rowsHtml ||
        `<div class="p-8 text-center">
           <p class="text-sm text-stone-400">Aún no tienes documentos propios. Crea el primero — zonas de domicilio, alérgenos, parqueadero, políticas...</p>
           <a href="/admin/kb/new" class="inline-block mt-3 px-4 py-2 rounded-lg bg-stone-200 hover:bg-orange-600 border border-stone-300 hover:border-orange-500 text-xs font-medium text-stone-800 hover:text-white transition">+ Crear primer documento</a>
         </div>`
      }
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500">
      <span>Tu base tiene <strong class="text-stone-300">${docs.length}</strong> documentos (${totalChunks} fragmentos indexados en Vectorize / D1).</span>
      <form method="POST" action="/admin/kb/reindex">
        <button class="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 inline-flex items-center gap-1.5 cursor-pointer transition">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
          <span>Reindexar todo</span>
        </button>
      </form>
    </div>
  `;
}

export function renderKbEditorView(doc?: KbDocumentRow | null): string {
  const isEdit = Boolean(doc);
  const action = isEdit ? `/admin/kb/${encodeURIComponent(doc!.id)}` : "/admin/kb";
  const initialContent = doc?.content ?? "";

  return `
    <div class="mb-5">
      <a href="/admin/kb" class="inline-flex items-center gap-1.5 text-xs font-medium text-orange-400 hover:text-orange-300">
        <span>← Volver a Conocimiento</span>
      </a>
    </div>

    <div class="bg-stone-900 border border-stone-800 rounded-xl p-6 max-w-4xl">
      <h1 class="text-xl font-bold text-stone-100 mb-5">${isEdit ? "Editar documento" : "+ Nuevo documento"}</h1>

      <form method="POST" action="${action}" enctype="multipart/form-data" class="space-y-5">
        <div>
          <label class="block text-sm font-semibold text-stone-200">Título</label>
          <p class="text-xs text-stone-400 mt-0.5 mb-2">Un nombre claro del tema (el bot lo ve como contexto).</p>
          <input name="title" required value="${escapeHtml(doc?.title ?? "")}" placeholder="Ej. Zonas de domicilio, alérgenos o parqueadero"
            class="w-full bg-stone-950 border border-stone-800 focus:border-orange-500 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 outline-none" />
        </div>

        <div>
          <label class="block text-sm font-semibold text-stone-200">Archivo de texto opcional (.txt / .md)</label>
          <p class="text-xs text-stone-400 mt-0.5 mb-2">Si subes un archivo de texto, su contenido reemplazará o llenará el cuadro de abajo automáticamente.</p>
          <input type="file" name="file" accept=".txt,.md,.csv" onchange="loadKbTextFile(this)"
            class="block text-xs text-stone-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-stone-700 file:bg-stone-800 file:text-stone-200 hover:file:bg-stone-700 cursor-pointer" />
        </div>

        <div>
          <div class="flex items-center justify-between gap-2">
            <label class="block text-sm font-semibold text-stone-200">Contenido</label>
            <span id="kbCharCount" class="text-[11px] font-mono text-stone-400">${initialContent.length.toLocaleString("es-CO")} / 24,000</span>
          </div>
          <p class="text-xs text-stone-400 mt-0.5 mb-2">Escribe en lenguaje natural, como se lo explicarías a un empleado nuevo. Máximo 24,000 caracteres.</p>
          <textarea id="kbContentInput" name="content" rows="12" maxlength="24000" required
            oninput="updateKbCount()"
            placeholder="Ej. Hacemos domicilios en toda la zona norte y centro con un costo de $5.000 COP (gratis por compras mayores a $70.000). Tiempo estimado de 35 a 45 minutos. Contamos con parqueadero gratuito para clientes y opciones sin gluten en papas rústicas."
            class="w-full bg-stone-950 border border-stone-800 focus:border-orange-500 rounded-lg px-3.5 py-3 text-sm text-stone-100 leading-relaxed outline-none">${escapeHtml(initialContent)}</textarea>
        </div>

        <div class="flex items-center gap-3 pt-1">
          <button class="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer transition">Guardar e indexar</button>
          <a href="/admin/kb" class="px-4 py-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300">Cancelar</a>
        </div>
      </form>
    </div>

    <script>
      function updateKbCount() {
        const el = document.getElementById("kbContentInput");
        const out = document.getElementById("kbCharCount");
        if (el && out) out.textContent = el.value.length.toLocaleString("es-CO") + " / 24,000";
      }
      function loadKbTextFile(input) {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function(e) {
          const el = document.getElementById("kbContentInput");
          if (el && typeof e.target.result === "string") {
            el.value = e.target.result.slice(0, 24000);
            updateKbCount();
          }
        };
        reader.readAsText(file);
      }
    </script>
  `;
}
