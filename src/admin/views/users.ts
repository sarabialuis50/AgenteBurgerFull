import { escapeHtml } from "../../public/privacy";
import { parseUserPermissions, type AdminUserRow } from "../../db/users";
import { ADMIN_SECTION_GROUPS, ROLE_PRESETS } from "../permissions";
import {
  PLAN_LABELS,
  normalizePlan,
  planAllowsSection,
  planBadge,
  sectionMinPlan,
  type PlanId,
} from "../../plans";

const PEDIDOS_PRESET_SECTIONS =
  ROLE_PRESETS.find((p) => p.id === "pedidos")?.sections ?? [];

const SECTION_LABEL_BY_KEY: Record<string, string> = Object.fromEntries(
  ADMIN_SECTION_GROUPS.flatMap((g) => g.sections.map((s) => [s.key, s.label])),
);

function badgeHtml(required: PlanId | null, small = false): string {
  const badge = planBadge(required);
  if (!badge) return "";
  const cls =
    badge === "Plus"
      ? "bg-cyan-500/15 text-cyan-800 border-cyan-500/40"
      : "bg-orange-500/20 text-orange-700 border-orange-500/40";
  return `<span class="ml-auto px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none border ${cls} shrink-0">${badge}</span>`;
}

function renderPermissionCheckboxes(
  selected: Set<string>,
  formScopeId: string,
  plan: PlanId,
): string {
  return ADMIN_SECTION_GROUPS.map((group, idx) => {
    const groupId = `${formScopeId}-grp-${idx}`;
    const isKdsGroup = group.sections.some((s) => s.key.startsWith("kds-"));
    const itemsGridCls = isKdsGroup ? "grid grid-cols-1 gap-1.5" : "grid grid-cols-1 sm:grid-cols-2 gap-1.5";
    const itemsHtml = group.sections
      .map((sec) => {
        const required = sectionMinPlan(sec.key);
        const allowed = planAllowsSection(plan, sec.key);
        if (!allowed) {
          const requiredLabel = PLAN_LABELS[required ?? "pro"];
          return `<label class="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-stone-50 border border-stone-300 text-xs text-stone-500 cursor-not-allowed opacity-80" title="Disponible en Plan ${escapeHtml(requiredLabel)}">
            <input type="checkbox" disabled class="w-3.5 h-3.5 rounded" />
            <span class="truncate">${escapeHtml(sec.label)}</span>
            ${badgeHtml(required)}
          </label>`;
        }
        return `<label class="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 hover:border-stone-400 text-xs text-stone-800 cursor-pointer transition">
          <input type="checkbox" name="perm" value="${escapeHtml(sec.key)}" data-group-target="${groupId}" ${selected.has(sec.key) ? "checked" : ""} />
          <span class="truncate">${escapeHtml(sec.label)}</span>
        </label>`;
      })
      .join("");

    return `<div class="p-3 rounded-xl bg-stone-950/60 border border-stone-300 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-stone-300">${escapeHtml(group.title)}</span>
        <button type="button" data-toggle-group="${groupId}" class="text-[10px] font-semibold text-orange-400 hover:text-orange-300 cursor-pointer">Seleccionar grupo</button>
      </div>
      <div class="${itemsGridCls}">
        ${itemsHtml}
      </div>
    </div>`;
  }).join("");
}

export function renderUsersView(opts: {
  users: AdminUserRow[];
  msg?: string;
  error?: string;
  plan?: PlanId;
}): string {
  const plan = normalizePlan(opts.plan);
  const allowedSections = (sections: string[]) =>
    sections.filter((key) => planAllowsSection(plan, key));
  const defaultPerms = new Set(allowedSections(PEDIDOS_PRESET_SECTIONS));

  const presetButtonsHtml = ROLE_PRESETS.map(
    (p) =>
      `<button type="button" data-preset="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded-lg bg-white hover:bg-orange-50 border border-stone-300 hover:border-orange-500 text-[11px] font-medium text-stone-800 hover:text-orange-700 cursor-pointer transition shadow-xs">${escapeHtml(p.label)}</button>`,
  ).join("");

  const createCheckboxesHtml = renderPermissionCheckboxes(defaultPerms, "create-user", plan);

  const userCardsHtml =
    opts.users.length === 0
      ? `<div class="p-6 text-center bg-stone-900 border border-stone-800 rounded-xl text-xs text-stone-400">
           Aún no has creado usuarios adicionales. Crea el primero arriba (por ejemplo un <strong>Encargado de Pedidos</strong>).
         </div>`
      : opts.users
          .map((u, idx) => {
            const perms = parseUserPermissions(u);
            const selected = new Set(perms);
            const active = u.active === 1;
            const permBadges =
              perms.length > 0
                ? perms
                    .map(
                      (k) =>
                        `<span class="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-[11px] text-stone-300">${escapeHtml(SECTION_LABEL_BY_KEY[k] || k)}</span>`,
                    )
                    .join("")
                : `<span class="text-[11px] text-amber-300">Sin secciones habilitadas</span>`;

            return `<div class="bg-stone-900 border ${active ? "border-stone-800" : "border-stone-800/60 opacity-75"} rounded-xl p-5 space-y-3">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <h3 class="text-sm font-bold text-stone-100">${escapeHtml(u.display_name)}</h3>
                    <span class="text-xs font-mono text-stone-400">@${escapeHtml(u.username)}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-500/15 text-orange-300 border border-orange-500/35">${escapeHtml(u.role_label)}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      active
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                        : "bg-stone-800 text-stone-400 border-stone-700"
                    }">${active ? "Activo" : "Inactivo"}</span>
                  </div>
                  <div class="flex flex-wrap gap-1.5 mt-2">${permBadges}</div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <form method="POST" action="/admin/users/${encodeURIComponent(u.id)}/toggle">
                    <button type="submit" class="px-2.5 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 border border-stone-300 text-xs font-medium text-stone-800 cursor-pointer transition">
                      ${active ? "Desactivar" : "Activar"}
                    </button>
                  </form>
                  <form method="POST" action="/admin/users/${encodeURIComponent(u.id)}/delete" onsubmit="return confirm('¿Eliminar al usuario @${escapeHtml(u.username)}?')">
                    <button type="submit" class="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-red-600 text-xs font-medium text-white cursor-pointer transition">Eliminar</button>
                  </form>
                </div>
              </div>

              <details class="pt-2 border-t border-stone-800/80">
                <summary class="text-xs font-semibold text-orange-400 hover:text-orange-300 cursor-pointer select-none">
                  Editar permisos y contraseña
                </summary>
                <form method="POST" action="/admin/users/${encodeURIComponent(u.id)}" class="mt-4 space-y-4">
                  <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label class="text-[11px] text-stone-400">Nombre completo *</label>
                      <input name="display_name" required value="${escapeHtml(u.display_name)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label class="text-[11px] text-stone-400">Cargo / Rol</label>
                      <input name="role_label" value="${escapeHtml(u.role_label)}" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label class="text-[11px] text-stone-400">Nueva contraseña (opcional)</label>
                      <input name="password" type="password" minlength="4" placeholder="Dejar vacío para mantener" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-1.5 text-xs" />
                    </div>
                  </div>

                  <input type="hidden" name="active" value="${active ? "1" : "0"}" />

                  <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    ${renderPermissionCheckboxes(selected, `edit-user-${idx}`, plan)}
                  </div>

                  <div class="flex justify-end">
                    <button type="submit" class="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer">
                      Guardar cambios de @${escapeHtml(u.username)}
                    </button>
                  </div>
                </form>
              </details>
            </div>`;
          })
          .join("");

  const presetsJson = JSON.stringify(
    Object.fromEntries(
      ROLE_PRESETS.map((p) => [
        p.id,
        { label: p.label, sections: allowedSections(p.sections) },
      ]),
    ),
  );

  return `
    <div class="mb-6">
      <h1 class="text-2xl font-bold">Usuarios y Permisos por Sección</h1>
      <p class="text-sm text-stone-400 mt-1">
        El usuario <strong class="text-stone-200">admin</strong> (Super Admin) siempre ve todas las secciones habilitadas por el plan. Cada usuario del equipo que crees aquí solo verá las secciones que marques abajo.
        Las secciones con candado <span class="text-orange-300 font-semibold">PRO</span>/<span class="text-cyan-700 font-semibold">PLUS</span> están bloqueadas por el plan del restaurante y no se pueden asignar.
      </p>
    </div>

    ${opts.msg ? `<div class="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">${escapeHtml(opts.msg)}</div>` : ""}
    ${opts.error ? `<div class="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">${escapeHtml(opts.error)}</div>` : ""}

    <form id="create-user-form" method="POST" action="/admin/users" class="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-4 mb-6">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <h2 class="text-base font-semibold">Crear nuevo usuario</h2>
        <span class="text-[11px] text-stone-400">Iniciar sesión en <code class="text-orange-300">/admin/login</code></span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label class="text-xs text-stone-400">Nombre completo *</label>
          <input name="display_name" required placeholder="Ej. Laura Gómez" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Usuario de acceso *</label>
          <input name="username" required pattern="[a-zA-Z0-9._-]{3,32}" placeholder="Ej. pedidos1" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Cargo / Rol</label>
          <input id="create-role-label" name="role_label" value="Encargado de Pedidos" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="text-xs text-stone-400">Contraseña *</label>
          <input name="password" type="password" required minlength="4" placeholder="Mín. 4 caracteres" class="w-full mt-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-sm" />
        </div>
      </div>

      <div class="space-y-2 pt-1">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <span class="text-xs font-semibold text-stone-300">Perfiles rápidos (aplicar plantilla de permisos):</span>
          <div class="flex flex-wrap gap-1.5">${presetButtonsHtml}</div>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        ${createCheckboxesHtml}
      </div>

      <div class="flex justify-end">
        <button type="submit" class="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-sm font-semibold text-white cursor-pointer">
          Crear usuario
        </button>
      </div>
    </form>

    <div class="space-y-3">
      <h2 class="text-base font-semibold">Usuarios registrados</h2>

      <div class="bg-stone-900 border border-orange-500/35 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-bold text-stone-100">Administrador Principal</h3>
            <span class="text-xs font-mono text-orange-300">@admin</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-orange-500/20 text-orange-300 border border-orange-500/40">Super Admin</span>
          </div>
          <p class="text-xs text-stone-400 mt-1">
            Acceso total garantizado a todas las secciones y gestión de usuarios. Su contraseña se controla con <code class="text-stone-300">DASHBOARD_PASSWORD</code>.
          </p>
        </div>
      </div>

      ${userCardsHtml}
    </div>

    <script>
      (function () {
        var PRESETS = ${presetsJson};
        var createForm = document.getElementById("create-user-form");
        var roleInput = document.getElementById("create-role-label");

        document.querySelectorAll("[data-preset]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            if (!createForm) return;
            var key = btn.getAttribute("data-preset");
            var preset = PRESETS[key];
            if (!preset) return;
            var allow = {};
            for (var i = 0; i < preset.sections.length; i++) {
              allow[preset.sections[i]] = true;
            }
            createForm.querySelectorAll('input[type="checkbox"][name="perm"]').forEach(function (cb) {
              cb.checked = Boolean(allow[cb.value]);
            });
            if (roleInput && preset.label) {
              roleInput.value = preset.label;
            }
          });
        });

        document.querySelectorAll("[data-toggle-group]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var targetId = btn.getAttribute("data-toggle-group");
            var boxes = document.querySelectorAll('input[type="checkbox"][data-group-target="' + targetId + '"]');
            if (!boxes.length) return;
            var allChecked = true;
            boxes.forEach(function (cb) {
              if (!cb.checked) allChecked = false;
            });
            boxes.forEach(function (cb) {
              cb.checked = !allChecked;
            });
          });
        });
      })();
    </script>
  `;
}
