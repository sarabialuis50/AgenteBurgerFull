/**
 * Catálogo de secciones del Panel Admin y reglas de acceso por usuario.
 * La clave de cada sección coincide con el id del ítem del menú lateral.
 */

export interface AdminSectionDef {
  key: string;
  label: string;
  group: string;
}

export const ADMIN_SECTION_GROUPS: { title: string; sections: AdminSectionDef[] }[] = [
  {
    title: "Inicio",
    sections: [{ key: "overview", label: "Resumen", group: "Inicio" }],
  },
  {
    title: "Operación diaria",
    sections: [
      { key: "conversations", label: "Chats", group: "Operación diaria" },
      { key: "menu", label: "Menú", group: "Operación diaria" },
      { key: "tables", label: "Mesas", group: "Operación diaria" },
      { key: "orders", label: "Pedidos", group: "Operación diaria" },
      { key: "customers", label: "Clientes", group: "Operación diaria" },
      { key: "reservations", label: "Reservas", group: "Operación diaria" },
    ],
  },
  {
    title: "Mi agente",
    sections: [
      { key: "agent-settings", label: "Ajustes", group: "Mi agente" },
      { key: "improvements", label: "Mejoras", group: "Mi agente" },
      { key: "connections", label: "Conexiones", group: "Mi agente" },
      { key: "kb", label: "Conocimiento", group: "Mi agente" },
      { key: "payments", label: "Medios de pago", group: "Mi agente" },
    ],
  },
  {
    title: "Análisis",
    sections: [
      { key: "costs", label: "Costos", group: "Análisis" },
      { key: "metrics", label: "Métricas", group: "Análisis" },
      { key: "ai-analytics", label: "Análisis IA", group: "Análisis" },
    ],
  },
  {
    title: "Pantallas KDS",
    sections: [
      { key: "kds-oculta", label: "Cocina Oculta", group: "Pantallas KDS" },
      { key: "kds-local", label: "Cocina Local", group: "Pantallas KDS" },
    ],
  },
  {
    title: "Sistema",
    sections: [{ key: "settings", label: "Configuración", group: "Sistema" }],
  },
];

export const ALL_SECTION_KEYS: string[] = ADMIN_SECTION_GROUPS.flatMap((g) => g.sections.map((s) => s.key));

/** Sección exclusiva del Super Admin (no asignable a otros usuarios). */
export const USERS_SECTION_KEY = "users";

export const SECTION_HOME: Record<string, string> = {
  overview: "/admin/overview",
  conversations: "/admin/conversations",
  menu: "/admin/menu",
  tables: "/admin/tables",
  orders: "/admin/orders",
  customers: "/admin/customers",
  reservations: "/admin/reservations",
  "agent-settings": "/admin/agent-settings",
  improvements: "/admin/improvements",
  connections: "/admin/connections",
  kb: "/admin/kb",
  payments: "/admin/payments",
  costs: "/admin/costs",
  metrics: "/admin/metrics",
  "ai-analytics": "/admin/ai-analytics",
  "kds-oculta": "/cocina/oculta",
  "kds-local": "/cocina/local",
  settings: "/admin/settings",
};

export const ROLE_PRESETS: { id: string; label: string; sections: string[] }[] = [
  {
    id: "pedidos",
    label: "Encargado de Pedidos",
    sections: ["overview", "conversations", "menu", "tables", "orders", "customers", "reservations"],
  },
  {
    id: "operacion_kds",
    label: "Operación + Cocinas KDS",
    sections: ["overview", "conversations", "menu", "tables", "orders", "customers", "reservations", "kds-oculta", "kds-local"],
  },
  {
    id: "cocina",
    label: "Solo Pantallas KDS",
    sections: ["kds-oculta", "kds-local"],
  },
  {
    id: "contador",
    label: "Contador / Finanzas",
    sections: ["overview", "orders", "costs", "metrics", "ai-analytics"],
  },
  {
    id: "todo",
    label: "Acceso completo (sin Usuarios)",
    sections: [...ALL_SECTION_KEYS],
  },
];

export function sanitizePermissions(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const valid = new Set(ALL_SECTION_KEYS);
  return [...new Set(list.map((x) => String(x)).filter((k) => valid.has(k)))];
}

export interface AdminSessionUser {
  id: string;
  username: string;
  displayName: string;
  roleLabel: string;
  isSuperAdmin: boolean;
  permissions: string[];
}

export function userCan(user: AdminSessionUser | undefined | null, section: string): boolean {
  // Fail-closed: sin usuario no se concede ninguna sección. Las llamadas
  // internas deben pasar explícitamente un usuario (o el super admin).
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  if (section === USERS_SECTION_KEY) return false;
  return user.permissions.includes(section);
}

/** Primera sección accesible del usuario (para redirigir tras el login). */
export function firstAllowedHref(user: AdminSessionUser): string {
  if (userCan(user, "overview")) return "/admin/overview";
  for (const key of ALL_SECTION_KEYS) {
    if (userCan(user, key) && SECTION_HOME[key]?.startsWith("/admin/")) return SECTION_HOME[key];
  }
  for (const key of ALL_SECTION_KEYS) {
    if (userCan(user, key) && SECTION_HOME[key]) return SECTION_HOME[key];
  }
  return "/admin/sin-acceso";
}

/**
 * Determina qué sección protege una ruta del panel (relativa a /admin).
 * Devuelve null para rutas abiertas a cualquier usuario autenticado.
 */
export function sectionForPath(path: string): string | null {
  const p = path.replace(/^\/admin/, "") || "/";
  const first = p.split("/")[1] ?? "";
  switch (first) {
    case "":
    case "login":
    case "logout":
    case "sin-acceso":
    case "notifications":
    case "tickets":
      return null;
    case "overview":
      return "overview";
    case "conversations":
      return "conversations";
    case "menu":
      return "menu";
    case "tables":
    case "mesas":
      return "tables";
    case "orders":
      return "orders";
    case "customers":
    case "clientes":
      return "customers";
    case "reservations":
      return "reservations";
    case "agent-settings":
    case "ajustes":
      return "agent-settings";
    case "improvements":
    case "mejoras":
      return "improvements";
    case "connections":
    case "conexiones":
      return "connections";
    case "kb":
      return "kb";
    case "payments":
    case "medios-de-pago":
      return "payments";
    case "costs":
      return "costs";
    case "metrics":
      return "metrics";
    case "ai-analytics":
      return "ai-analytics";
    case "settings":
    case "configuracion":
      return "settings";
    case "users":
    case "usuarios":
      return USERS_SECTION_KEY;
    default:
      return USERS_SECTION_KEY; // rutas desconocidas: solo Super Admin
  }
}
