import type { Env } from "../env";
import type { AgentSuperpowers } from "../config";
import type { ReplyMedia } from "../channels/types";
import { consultarMenuTool } from "./consultarMenu";
import { consultarHorarioTool } from "./consultarHorario";
import { consultarMesasTool } from "./consultarMesas";
import { crearReservaTool } from "./crearReserva";
import { crearPedidoTool } from "./crearPedido";
import { consultarMediosPagoTool } from "./mediosPago";
import { handoffHumanoTool } from "./handoffHumano";
import { buscarConocimientoTool } from "./buscarConocimiento";
import { registrarClienteTool } from "./registrarCliente";

export interface BuildToolsOptions {
  baseUrl?: string;
  onAttachMedia?: (media: ReplyMedia) => void;
  superpowers?: Partial<AgentSuperpowers>;
}

export function buildRestaurantTools(
  env: Env,
  getConversationId: () => string | null,
  opts: BuildToolsOptions = {},
): Record<string, any> {
  const sp = opts.superpowers ?? {};
  const tools: Record<string, any> = {
    consultarMenu: consultarMenuTool(env),
    consultarHorario: consultarHorarioTool(env),
    buscarConocimiento: buscarConocimientoTool(env),
    registrarCliente: registrarClienteTool(env, getConversationId),
  };

  if (sp.reservations !== false) {
    tools.consultarMesas = consultarMesasTool(env);
    tools.crearReserva = crearReservaTool(env, getConversationId);
  }
  if (sp.orders !== false) {
    tools.crearPedido = crearPedidoTool(env, getConversationId);
  }
  if (sp.payments !== false) {
    tools.consultarMediosPago = consultarMediosPagoTool(env, {
      baseUrl: opts.baseUrl,
      onAttachMedia: opts.onAttachMedia,
    });
  }
  if (sp.handoff !== false) {
    tools.handoffHumano = handoffHumanoTool(env, getConversationId);
  }

  return tools;
}
