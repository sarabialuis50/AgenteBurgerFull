import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { PaymentsRepo } from "../db/payments";
import type { ReplyMedia } from "../channels/types";

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .toLowerCase();
}

export interface MediosPagoToolOptions {
  baseUrl?: string;
  onAttachMedia?: (media: ReplyMedia) => void;
}

export function consultarMediosPagoTool(
  env: Env,
  opts: MediosPagoToolOptions = {},
) {
  return tool({
    description:
      "Consulta los medios de pago activos (Nequi, Daviplata, Bre-B, Cuentas de Ahorro, Bold, PayPal, Otros) con número de cuenta, instrucciones, enlace a tarjeta interactiva (para copiar número y ver QR) y adjunta automáticamente la imagen del QR cuando el cliente elige un medio específico.",
    inputSchema: z.object({
      metodo: z
        .string()
        .optional()
        .describe("Medio de pago elegido por el cliente (ej. Nequi, Daviplata, Bre-B, Ahorros, Bold, PayPal)"),
      total: z
        .number()
        .optional()
        .describe("Monto total del pedido para incluirlo en la tarjeta de pago"),
      pedidoId: z
        .string()
        .optional()
        .describe("ID del pedido si ya se creó"),
    }),
    execute: async ({ metodo, total, pedidoId }) => {
      const db = new Db(env.DB);
      const repo = new PaymentsRepo(db);
      await repo.ensureDefaults();
      const enabled = await repo.listEnabled();

      if (enabled.length === 0) {
        return {
          totalActivos: 0,
          medios: [],
          nota: "El restaurante aún no ha activado medios de pago digitales en el panel.",
        };
      }

      const cleanBase = (opts.baseUrl || env.DASHBOARD_BASE_URL || "").replace(/\/$/, "");
      const buildCardUrl = (slug: string) => {
        if (!cleanBase) return undefined;
        const params = new URLSearchParams();
        if (total && total > 0) params.set("total", String(Math.round(total)));
        if (pedidoId) params.set("pedido", pedidoId);
        const qs = params.toString();
        return `${cleanBase}/pagos/${encodeURIComponent(slug)}${qs ? `?${qs}` : ""}`;
      };

      const matched = metodo?.trim()
        ? enabled.filter((m) => {
            const q = norm(metodo);
            return norm(m.name).includes(q) || norm(m.slug).includes(q);
          })
        : enabled;

      const list = matched.length > 0 ? matched : enabled;

      if (metodo?.trim() && matched.length > 0 && cleanBase && opts.onAttachMedia) {
        for (const m of matched) {
          if (m.qr_data_url) {
            opts.onAttachMedia({
              type: "image",
              url: `${cleanBase}/pagos/${encodeURIComponent(m.slug)}/qr`,
              caption: `${m.name}${m.account_number ? ` · ${m.account_number}` : ""}`,
            });
          }
        }
      }

      return {
        totalActivos: enabled.length,
        coincidenciaExacta: Boolean(metodo?.trim() && matched.length > 0),
        medios: list.map((m) => ({
          medio: m.name,
          etiqueta: m.account_label,
          cuenta: m.account_number || undefined,
          titular: m.holder_name || undefined,
          instrucciones: m.instructions || undefined,
          tieneQr: Boolean(m.qr_data_url),
          tarjetaUrl: buildCardUrl(m.slug),
        })),
      };
    },
  });
}
