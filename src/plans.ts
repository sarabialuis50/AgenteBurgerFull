/**
 * Planes comerciales del producto.
 *
 * El plan es el TECHO de funciones del restaurante: lo define el proveedor
 * (variable/secreto `PLAN`) y ningún usuario del panel puede subirlo.
 * Los permisos de `permissions.ts` solo reparten, dentro del techo, a quién
 * se le muestra cada sección habilitada.
 *
 * Regla de evaluación:
 *   1) ¿El plan incluye la sección?  NO → vista bloqueada para todos.
 *   2) ¿El usuario tiene el permiso? NO → la sección no aparece en su menú.
 */

export type PlanId = "basico" | "pro" | "plus";

export const PLAN_ORDER: PlanId[] = ["basico", "pro", "plus"];

export const PLAN_LABELS: Record<PlanId, string> = {
  basico: "Básico",
  pro: "PRO",
  plus: "PLUS",
};

export interface PlanFeature {
  section: string;
  title: string;
  required: PlanId;
  description: string;
  bullets: string[];
}

export const PLAN_FEATURES: Record<string, PlanFeature> = {
  tables: {
    section: "tables",
    title: "Mesas y pedidos en mesa",
    required: "pro",
    description: "Administra el salón, genera códigos QR por mesa y recibe pedidos en mesa.",
    bullets: [
      "Mapa de mesas con estados y zonas",
      "Carta digital con código QR por mesa",
      "Pedidos en mesa enviados a Cocina Local",
    ],
  },
  reservations: {
    section: "reservations",
    title: "Reservas de mesa",
    required: "pro",
    description: "Agenda reservas, controla cupos por franja y confirma la asistencia.",
    bullets: [
      "Cupos y disponibilidad por franja horaria",
      "Asignación automática de mesa",
      "Confirmaciones y control de asistencia",
    ],
  },
  "kds-local": {
    section: "kds-local",
    title: "Cocina Local (KDS)",
    required: "plus",
    description: "Pantalla de comandas para pedidos en mesa, para recoger y salón.",
    bullets: [
      "Comandas en tiempo real",
      "Control de mesas y reservas",
      "Cambio de estado de preparación",
    ],
  },
  "kds-oculta": {
    section: "kds-oculta",
    title: "Cocina Oculta (KDS)",
    required: "plus",
    description: "Pantalla exclusiva para preparación y despacho de domicilios.",
    bullets: [
      "Cola de domicilios en tiempo real",
      "Despacho y cambio de estados",
      "Independiente de la cocina del local",
    ],
  },
};

export function normalizePlan(raw: unknown): PlanId {
  const value = String(raw ?? "").trim().toLowerCase();
  if (value === "pro") return "pro";
  if (value === "plus" || value === "premium") return "plus";
  return "basico";
}

export function planRank(plan: PlanId): number {
  return PLAN_ORDER.indexOf(normalizePlan(plan));
}

export function sectionMinPlan(section: string): PlanId | null {
  return PLAN_FEATURES[section]?.required ?? null;
}

export function planAllowsSection(plan: PlanId, section: string): boolean {
  const required = sectionMinPlan(section);
  if (!required) return true;
  return planRank(plan) >= planRank(required);
}

export function planFeature(section: string): PlanFeature | null {
  return PLAN_FEATURES[section] ?? null;
}

export function planBadge(required: PlanId | null): "Pro" | "Plus" | null {
  if (required === "pro") return "Pro";
  if (required === "plus") return "Plus";
  return null;
}

/** Secciones bloqueadas por el plan (para filtros de UI y pruebas). */
export function lockedSections(plan: PlanId): string[] {
  return Object.keys(PLAN_FEATURES).filter((section) => !planAllowsSection(plan, section));
}

/**
 * Quita de un texto libre las menciones a funciones que el plan no incluye,
 * para que un mensaje guardado (por ejemplo el opt-out) no ofrezca reservas
 * ni pedidos en mesa cuando están bloqueados.
 */
export function maskLockedWording(text: string, plan: PlanId): string {
  let out = text;
  if (!planAllowsSection(plan, "reservations")) {
    out = out
      .replace(/\s+o reservar(?=[.,;:!?]|\s|$)/gi, "")
      .replace(/\breservar o\s+/gi, "")
      .replace(/\bo reservas?\b/gi, "");
  }
  if (!planAllowsSection(plan, "tables")) {
    out = out
      .replace(/\s+o en mesa\b/gi, "")
      .replace(/\ben mesa\b/gi, "")
      .replace(/\bpor mesa\b/gi, "");
  }
  return out.replace(/\s{2,}/g, " ").trim();
}
