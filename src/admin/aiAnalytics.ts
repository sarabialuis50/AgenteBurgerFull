import { generateText } from "ai";
import { costOfUsage, type RestaurantConfig } from "../config";
import { Db } from "../db/client";
import type { KitchenStation, OrderItemStored } from "../db/orders";
import type { Env } from "../env";
import { createDeepSeekAnalyticsModel, DEFAULT_DEEPSEEK_MODEL } from "../llm/provider";
import { getNowInTimezone } from "../tools/consultarHorario";

export type BiPeriod = "today" | "7d" | "month" | "all";
export type BiTab = "ejecutivo" | "contable" | "rentabilidad" | "consultor";
export type BiKitchenFilter = "all" | "cocina_oculta" | "cocina_local";

export interface SocialChannelStat {
  channel: string;
  label: string;
  color: string;
  conversations: number;
  messages: number;
  orders: number;
  revenue: number;
  percentRevenue: number;
  conversionRate: number;
}

export interface ServiceChannelStat {
  key: "domicilio" | "mesa" | "recoger";
  name: string;
  orders: number;
  amount: number;
  percent: number;
  color: string;
}

export interface LedgerOrder {
  id: string;
  shortId: string;
  createdAt: number;
  customerName: string;
  customerPhone: string;
  socialChannel: string;
  deliveryType: "domicilio" | "mesa" | "recoger";
  kitchenStation: KitchenStation;
  tableName: string | null;
  source: string;
  status: string;
  total: number;
  itemsCount: number;
  itemsSummary: string;
  notes: string;
}

export interface DishRankingItem {
  name: string;
  category: string;
  units: number;
  revenue: number;
  sharePercent: number;
}

export interface CategoryRevenueItem {
  category: string;
  units: number;
  revenue: number;
  sharePercent: number;
}

export interface TopCustomerItem {
  name: string;
  phone: string;
  channel: string;
  ordersCount: number;
  totalSpent: number;
  level: "Oro" | "Plata" | "Bronce";
}

export interface DailyTrendPoint {
  dateKey: string;
  label: string;
  revenue: number;
  revenueOculta: number;
  revenueLocal: number;
  orders: number;
  chats: number;
}

export interface AiAnalyticsData {
  period: BiPeriod;
  kitchenFilter: BiKitchenFilter;
  currency: string;
  restaurantName: string;
  generatedAt: number;
  kpis: {
    ingresosNetos: number;
    ventasHoy: number;
    ventasDomicilio: number;
    countDomicilio: number;
    ventasMesa: number;
    countMesa: number;
    ventasRecoger: number;
    countRecoger: number;
    ventasOculta: number;
    pedidosOculta: number;
    activosOculta: number;
    ventasLocal: number;
    pedidosLocal: number;
    activosLocal: number;
    pedidosQrMesa: number;
    ventasQrMesa: number;
    canceladosTotal: number;
    canceladosCount: number;
    pedidosProcesados: number;
    pedidosActivos: number;
    ticketPromedio: number;
    mesasOcupadas: number;
    mesasTotales: number;
    reservasPeriodo: number;
    reservasConfirmadas: number;
    comensalesReservados: number;
    reservasHoy: number;
    conversacionesPeriodo: number;
    tasaConversion: number;
    mensajesBotPeriodo: number;
    costoIaUsd: number;
    ticketsPeriodo: number;
    ticketsAbiertos: number;
    clientesUnicos: number;
  };
  dailyTrend: DailyTrendPoint[];
  socialChannels: SocialChannelStat[];
  serviceChannels: ServiceChannelStat[];
  ledgerOrders: LedgerOrder[];
  topDishes: DishRankingItem[];
  byCategory: CategoryRevenueItem[];
  topCustomers: TopCustomerItem[];
  alerts: {
    outOfStockCount: number;
    outOfStockNames: string[];
    openTicketsCount: number;
    pausedChatsCount: number;
  };
  aiEngine: {
    provider: "deepseek";
    model: string;
    configured: boolean;
  };
}

export interface AiInsightRecommendation {
  title: string;
  detail: string;
  tone: "blue" | "amber" | "purple";
}

const SOCIAL_CHANNEL_META: Record<string, { label: string; color: string }> = {
  whatsapp: { label: "WhatsApp", color: "#22c55e" },
  instagram: { label: "Instagram", color: "#ec4899" },
  messenger: { label: "Messenger", color: "#3b82f6" },
  telegram: { label: "Telegram", color: "#06b6d4" },
  web: { label: "Widget Web", color: "#f97316" },
  qr_mesa: { label: "QR en Mesa", color: "#a855f7" },
  directo: { label: "Directo", color: "#a8a29e" },
};

export function normalizePeriod(raw: string | undefined): BiPeriod {
  if (raw === "today" || raw === "7d" || raw === "month" || raw === "all") {
    return raw;
  }
  return "all";
}

export function normalizeTab(raw: string | undefined): BiTab {
  if (raw === "ejecutivo" || raw === "contable" || raw === "rentabilidad" || raw === "consultor") {
    return raw;
  }
  return "ejecutivo";
}

export function normalizeKitchenFilter(raw: string | undefined): BiKitchenFilter {
  if (raw === "cocina_oculta" || raw === "cocina_local" || raw === "all") {
    return raw;
  }
  return "all";
}

function periodStartMs(period: BiPeriod, now: number): number {
  const d = new Date(now);
  if (period === "today") {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  if (period === "7d") {
    return now - 7 * 24 * 3600_000;
  }
  if (period === "month") {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  }
  return 0;
}

function normalizeDeliveryType(raw: string | null | undefined): "domicilio" | "mesa" | "recoger" {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "mesa") return "mesa";
  if (v === "recoger" || v === "llevar" || v === "takeaway") return "recoger";
  return "domicilio";
}

function normalizeKitchenStation(raw: string | null | undefined, deliveryType: "domicilio" | "mesa" | "recoger"): KitchenStation {
  if (raw === "cocina_local") return "cocina_local";
  if (raw === "cocina_oculta") return "cocina_oculta";
  return deliveryType === "domicilio" ? "cocina_oculta" : "cocina_local";
}

function parseOrderItems(json: string): OrderItemStored[] {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x) => x && typeof x === "object");
  } catch {
    return [];
  }
}

export function formatMoneyCop(value: number, currency = "COP"): string {
  const amount = Math.round(Number(value || 0));
  if (currency.toUpperCase() === "COP") {
    return `$${amount.toLocaleString("es-CO")}`;
  }
  return `${currency} ${amount.toLocaleString("es-CO")}`;
}

export async function computeAiAnalytics(
  db: Db,
  cfg: RestaurantConfig,
  period: BiPeriod = "all",
  kitchenFilter: BiKitchenFilter = "all",
  now = Date.now(),
  env?: Partial<Env>,
): Promise<AiAnalyticsData> {
  const since = periodStartMs(period, now);
  const todayStart = periodStartMs("today", now);
  const sevenDaysAgo = now - 6 * 24 * 3600_000;

  const [
    ordersRows,
    convRows,
    msgRows,
    menuRows,
    tableRows,
    reservationRows,
    ticketRows,
    pausedRow,
  ] = await Promise.all([
    db.all<{
      id: string;
      conversation_id: string | null;
      customer_name: string | null;
      customer_phone: string | null;
      items_json: string;
      total: number;
      delivery_type: string;
      kitchen_station: string | null;
      table_name: string | null;
      source: string | null;
      notes: string | null;
      status: string;
      created_at: number;
      social_channel: string | null;
    }>(
      `SELECT o.id, o.conversation_id, o.customer_name, o.customer_phone,
              o.items_json, o.total, o.delivery_type, o.kitchen_station,
              o.table_name, o.source, o.notes, o.status, o.created_at,
              c.channel as social_channel
       FROM orders o
       LEFT JOIN conversations c ON c.id = o.conversation_id
       ORDER BY o.created_at DESC
       LIMIT 500`,
    ),
    db.all<{
      id: string;
      channel: string;
      channel_user_id: string;
      display_name: string | null;
      started_at: number;
      last_message_at: number;
    }>(
      `SELECT id, channel, channel_user_id, display_name, started_at, last_message_at
       FROM conversations
       WHERE last_message_at >= ?`,
      [since],
    ),
    db.all<{
      conversation_id: string;
      role: string;
      model_used: string | null;
      input_tokens: number | null;
      output_tokens: number | null;
      created_at: number;
      channel: string | null;
    }>(
      `SELECT m.conversation_id, m.role, m.model_used, m.input_tokens, m.output_tokens, m.created_at,
              c.channel as channel
       FROM messages m
       LEFT JOIN conversations c ON c.id = m.conversation_id
       WHERE m.created_at >= ?`,
      [since],
    ),
    db.all<{ id: string; name: string; category: string; available: number }>(
      "SELECT id, name, category, available FROM menu_items",
    ),
    db.all<{ status: string }>("SELECT status FROM restaurant_tables"),
    db.all<{ status: string; party_size: number; date: string; created_at: number }>(
      "SELECT status, party_size, date, created_at FROM reservations WHERE status != 'cancelada'",
    ),
    db.all<{ status: string; created_at: number }>(
      "SELECT status, created_at FROM tickets",
    ),
    db.first<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM conversations WHERE paused_until IS NOT NULL AND paused_until > ?",
      [now],
    ),
  ]);

  const menuById = new Map<string, { name: string; category: string }>();
  const menuByName = new Map<string, string>();
  const outOfStockNames: string[] = [];
  for (const m of menuRows) {
    menuById.set(m.id, { name: m.name, category: m.category });
    menuByName.set(m.name.trim().toLowerCase(), m.category);
    if (m.available === 0) outOfStockNames.push(m.name);
  }

  const enrichedOrders = ordersRows.map((o) => {
    const dt = normalizeDeliveryType(o.delivery_type);
    const station = normalizeKitchenStation(o.kitchen_station, dt);
    const src = (o.source || "bot").toLowerCase();
    const originChannel = src === "qr_mesa" ? "qr_mesa" : (o.social_channel || "directo").toLowerCase();
    return { ...o, dt, station, src, originChannel };
  });

  const isActiveStatus = (st: string) =>
    ["nuevo", "pendiente", "confirmado", "preparando", "en_preparacion"].includes(st);

  const activosOculta = enrichedOrders.filter(
    (o) => o.station === "cocina_oculta" && isActiveStatus(o.status),
  ).length;
  const activosLocal = enrichedOrders.filter(
    (o) => o.station === "cocina_local" && isActiveStatus(o.status),
  ).length;

  const stationOrders =
    kitchenFilter === "all"
      ? enrichedOrders
      : enrichedOrders.filter((o) => o.station === kitchenFilter);

  const periodOrders = stationOrders.filter((o) => o.created_at >= since);
  const validPeriodOrders = periodOrders.filter((o) => o.status !== "cancelado");
  const cancelledPeriodOrders = periodOrders.filter((o) => o.status === "cancelado");

  const ingresosNetos = validPeriodOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const ventasHoy = stationOrders
    .filter((o) => o.created_at >= todayStart && o.status !== "cancelado")
    .reduce((s, o) => s + Number(o.total || 0), 0);
  const canceladosTotal = cancelledPeriodOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const pedidosProcesados = validPeriodOrders.length;
  const pedidosActivos = stationOrders.filter((o) => isActiveStatus(o.status)).length;
  const ticketPromedio = pedidosProcesados > 0 ? Math.round(ingresosNetos / pedidosProcesados) : 0;

  let ventasDomicilio = 0;
  let countDomicilio = 0;
  let ventasMesa = 0;
  let countMesa = 0;
  let ventasRecoger = 0;
  let countRecoger = 0;
  let ventasOculta = 0;
  let pedidosOculta = 0;
  let ventasLocal = 0;
  let pedidosLocal = 0;
  let pedidosQrMesa = 0;
  let ventasQrMesa = 0;

  const dishMap = new Map<string, { name: string; category: string; units: number; revenue: number }>();
  const catMap = new Map<string, { category: string; units: number; revenue: number }>();
  const customerMap = new Map<
    string,
    { name: string; phone: string; channel: string; ordersCount: number; totalSpent: number }
  >();

  for (const o of validPeriodOrders) {
    const tot = Number(o.total || 0);

    if (o.dt === "mesa") {
      ventasMesa += tot;
      countMesa += 1;
    } else if (o.dt === "recoger") {
      ventasRecoger += tot;
      countRecoger += 1;
    } else {
      ventasDomicilio += tot;
      countDomicilio += 1;
    }

    if (o.station === "cocina_oculta") {
      ventasOculta += tot;
      pedidosOculta += 1;
    } else {
      ventasLocal += tot;
      pedidosLocal += 1;
    }

    if (o.src === "qr_mesa") {
      pedidosQrMesa += 1;
      ventasQrMesa += tot;
    }

    const items = parseOrderItems(o.items_json);
    for (const item of items) {
      const qty = Math.max(1, Number(item.quantity || 1));
      const rev = Number(item.subtotal || Number(item.unitPrice || 0) * qty);
      const itemName = (item.name || "Producto").trim();
      const category =
        menuById.get(item.menuItemId)?.category ||
        menuByName.get(itemName.toLowerCase()) ||
        "General";

      const prevDish = dishMap.get(itemName);
      if (prevDish) {
        prevDish.units += qty;
        prevDish.revenue += rev;
      } else {
        dishMap.set(itemName, { name: itemName, category, units: qty, revenue: rev });
      }

      const prevCat = catMap.get(category);
      if (prevCat) {
        prevCat.units += qty;
        prevCat.revenue += rev;
      } else {
        catMap.set(category, { category, units: qty, revenue: rev });
      }
    }

    const custKey = (o.customer_phone || o.customer_name || o.conversation_id || o.id).trim().toLowerCase();
    const prevCust = customerMap.get(custKey);
    if (prevCust) {
      prevCust.ordersCount += 1;
      prevCust.totalSpent += tot;
    } else {
      customerMap.set(custKey, {
        name: o.customer_name?.trim() || o.table_name || "Cliente",
        phone: o.customer_phone?.trim() || "",
        channel: o.originChannel,
        ordersCount: 1,
        totalSpent: tot,
      });
    }
  }

  const totalDishRevenue = Array.from(dishMap.values()).reduce((s, d) => s + d.revenue, 0);
  const topDishes: DishRankingItem[] = Array.from(dishMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10)
    .map((d) => ({
      ...d,
      sharePercent: totalDishRevenue > 0 ? Math.round((d.revenue / totalDishRevenue) * 100) : 0,
    }));

  const byCategory: CategoryRevenueItem[] = Array.from(catMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .map((c) => ({
      ...c,
      sharePercent: totalDishRevenue > 0 ? Math.round((c.revenue / totalDishRevenue) * 100) : 0,
    }));

  const topCustomers: TopCustomerItem[] = Array.from(customerMap.values())
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, 6)
    .map((c) => ({
      ...c,
      level: c.totalSpent >= 150000 || c.ordersCount >= 5 ? "Oro" : c.totalSpent >= 60000 || c.ordersCount >= 2 ? "Plata" : "Bronce",
    }));

  // Service channels (Dual: Domicilio · Oculta, En Mesa · Local, Para Recoger · Local)
  const totalService = ventasDomicilio + ventasMesa + ventasRecoger;
  const serviceChannels: ServiceChannelStat[] = [
    {
      key: "domicilio",
      name: "Domicilio · Oculta",
      orders: countDomicilio,
      amount: ventasDomicilio,
      percent: totalService > 0 ? Math.round((ventasDomicilio / totalService) * 100) : 0,
      color: "#f97316",
    },
    {
      key: "mesa",
      name: "En Mesa · Local",
      orders: countMesa,
      amount: ventasMesa,
      percent: totalService > 0 ? Math.round((ventasMesa / totalService) * 100) : 0,
      color: "#22c55e",
    },
    {
      key: "recoger",
      name: "Para Recoger · Local",
      orders: countRecoger,
      amount: ventasRecoger,
      percent: totalService > 0 ? Math.round((ventasRecoger / totalService) * 100) : 0,
      color: "#3b82f6",
    },
  ];

  // Origin / Social channels breakdown (including QR en Mesa)
  const channelOrder = ["whatsapp", "instagram", "messenger", "telegram", "web", "qr_mesa"];
  const socialMap = new Map<
    string,
    { conversations: Set<string>; messages: number; orders: number; revenue: number }
  >();
  for (const ch of channelOrder) {
    socialMap.set(ch, { conversations: new Set(), messages: 0, orders: 0, revenue: 0 });
  }
  const ensureSocial = (ch: string) => {
    const k = ch.toLowerCase() || "directo";
    if (!socialMap.has(k)) {
      socialMap.set(k, { conversations: new Set(), messages: 0, orders: 0, revenue: 0 });
    }
    return socialMap.get(k)!;
  };

  for (const c of convRows) {
    ensureSocial(c.channel).conversations.add(c.id);
  }
  let mensajesBotPeriodo = 0;
  let costoIaUsd = 0;
  for (const m of msgRows) {
    if (m.channel) {
      ensureSocial(m.channel).messages += 1;
    }
    if (m.role === "assistant") {
      mensajesBotPeriodo += 1;
      costoIaUsd += costOfUsage(m.model_used, m.input_tokens ?? 0, m.output_tokens ?? 0);
    }
  }
  for (const o of validPeriodOrders) {
    const bucket = ensureSocial(o.originChannel);
    bucket.orders += 1;
    bucket.revenue += Number(o.total || 0);
  }

  const socialChannels: SocialChannelStat[] = Array.from(socialMap.entries())
    .filter(([k, v]) => channelOrder.includes(k) || v.orders > 0 || v.conversations.size > 0)
    .map(([k, v]) => {
      const meta = SOCIAL_CHANNEL_META[k] ?? { label: k.toUpperCase(), color: "#a8a29e" };
      const convCount = v.conversations.size;
      const denom = k === "qr_mesa" ? v.orders : convCount;
      return {
        channel: k,
        label: meta.label,
        color: meta.color,
        conversations: convCount,
        messages: v.messages,
        orders: v.orders,
        revenue: v.revenue,
        percentRevenue: ingresosNetos > 0 ? Math.round((v.revenue / ingresosNetos) * 100) : 0,
        conversionRate: denom > 0 ? Math.min(100, Math.round((v.orders / denom) * 100)) : 0,
      };
    });

  // 7-day trend (with Cocina Oculta vs Cocina Local series)
  const trendBuckets = new Map<string, DailyTrendPoint>();
  for (let i = 6; i >= 0; i--) {
    const dayDate = new Date(now - i * 24 * 3600_000);
    const key = dayDate.toISOString().slice(0, 10);
    const label = dayDate.toLocaleDateString("es-CO", { weekday: "short", day: "numeric" });
    trendBuckets.set(key, {
      dateKey: key,
      label,
      revenue: 0,
      revenueOculta: 0,
      revenueLocal: 0,
      orders: 0,
      chats: 0,
    });
  }
  for (const o of stationOrders) {
    if (o.status === "cancelado" || o.created_at < sevenDaysAgo) continue;
    const key = new Date(o.created_at).toISOString().slice(0, 10);
    const b = trendBuckets.get(key);
    if (b) {
      const tot = Number(o.total || 0);
      b.revenue += tot;
      if (o.station === "cocina_oculta") b.revenueOculta += tot;
      else b.revenueLocal += tot;
      b.orders += 1;
    }
  }
  for (const c of convRows) {
    if (c.started_at < sevenDaysAgo) continue;
    const key = new Date(c.started_at).toISOString().slice(0, 10);
    const b = trendBuckets.get(key);
    if (b) b.chats += 1;
  }
  const dailyTrend = Array.from(trendBuckets.values());

  // Ledger orders
  const ledgerOrders: LedgerOrder[] = periodOrders.map((o) => {
    const items = parseOrderItems(o.items_json);
    const itemsSummary = items.map((i) => `${i.quantity}x ${i.name}`).join(" | ");
    return {
      id: o.id,
      shortId: o.id.slice(0, 8).toUpperCase(),
      createdAt: o.created_at,
      customerName: o.customer_name?.trim() || o.table_name || "Cliente",
      customerPhone: o.customer_phone?.trim() || "",
      socialChannel: o.originChannel,
      deliveryType: o.dt,
      kitchenStation: o.station,
      tableName: o.table_name?.trim() || null,
      source: o.src,
      status: o.status || "nuevo",
      total: Number(o.total || 0),
      itemsCount: items.reduce((s, i) => s + Math.max(1, Number(i.quantity || 1)), 0),
      itemsSummary,
      notes: o.notes?.trim() || "",
    };
  });

  // Tables, reservations, tickets, unique clients, conversion
  const mesasTotales = tableRows.filter((t) => t.status !== "inactiva").length;
  const mesasOcupadas = tableRows.filter((t) => t.status === "ocupada" || t.status === "reservada").length;
  const todayIso = getNowInTimezone(cfg.timezone, new Date(now)).dateIso;
  const periodReservations = reservationRows.filter((r) => r.created_at >= since);
  const reservasPeriodo = periodReservations.length;
  const reservasConfirmadas = periodReservations.filter(
    (r) => r.status === "confirmada" || r.status === "completada",
  ).length;
  const comensalesReservados = periodReservations.reduce(
    (s, r) => s + Math.max(0, Number(r.party_size || 0)),
    0,
  );
  const reservasHoy = reservationRows.filter((r) => r.date === todayIso).length;
  const ticketsPeriodo = ticketRows.filter((t) => t.created_at >= since).length;
  const ticketsAbiertos = ticketRows.filter((t) => t.status === "abierto").length;
  const conversacionesPeriodo = convRows.length;
  const uniqueUsers = new Set(convRows.map((c) => `${c.channel}:${c.channel_user_id}`));
  const botOrdersCount = validPeriodOrders.filter((o) => o.src !== "qr_mesa").length;
  const totalConversions = botOrdersCount + reservasPeriodo;
  const tasaConversion =
    conversacionesPeriodo > 0 ? Math.min(100, Math.round((totalConversions / conversacionesPeriodo) * 100)) : 0;

  return {
    period,
    kitchenFilter,
    currency: cfg.currency,
    restaurantName: cfg.restaurantName,
    generatedAt: now,
    kpis: {
      ingresosNetos,
      ventasHoy,
      ventasDomicilio,
      countDomicilio,
      ventasMesa,
      countMesa,
      ventasRecoger,
      countRecoger,
      ventasOculta,
      pedidosOculta,
      activosOculta,
      ventasLocal,
      pedidosLocal,
      activosLocal,
      pedidosQrMesa,
      ventasQrMesa,
      canceladosTotal,
      canceladosCount: cancelledPeriodOrders.length,
      pedidosProcesados,
      pedidosActivos,
      ticketPromedio,
      mesasOcupadas,
      mesasTotales,
      reservasPeriodo,
      reservasConfirmadas,
      comensalesReservados,
      reservasHoy,
      conversacionesPeriodo,
      tasaConversion,
      mensajesBotPeriodo,
      costoIaUsd,
      ticketsPeriodo,
      ticketsAbiertos,
      clientesUnicos: uniqueUsers.size,
    },
    dailyTrend,
    socialChannels,
    serviceChannels,
    ledgerOrders,
    topDishes,
    byCategory,
    topCustomers,
    alerts: {
      outOfStockCount: outOfStockNames.length,
      outOfStockNames: outOfStockNames.slice(0, 6),
      openTicketsCount: ticketsAbiertos,
      pausedChatsCount: pausedRow?.cnt ?? 0,
    },
    aiEngine: {
      provider: "deepseek",
      model: (cfg.deepseekModel || env?.DEEPSEEK_MODEL || DEFAULT_DEEPSEEK_MODEL).trim() || DEFAULT_DEEPSEEK_MODEL,
      configured: Boolean((cfg.deepseekApiKey || env?.DEEPSEEK_API_KEY || "").trim()),
    },
  };
}

export function buildDeterministicConsultantReply(question: string, data: AiAnalyticsData): string {
  const lower = question.toLowerCase();
  const fmt = (v: number) => formatMoneyCop(v, data.currency);
  const { kpis } = data;
  const scopeLabel =
    data.kitchenFilter === "cocina_oculta"
      ? "Cocina Oculta"
      : data.kitchenFilter === "cocina_local"
        ? "Cocina Local"
        : "Consolidado Dual (Cocina Oculta + Local)";

  if (lower.includes("qr")) {
    const pctQr =
      kpis.ingresosNetos > 0 ? Math.round((kpis.ventasQrMesa / kpis.ingresosNetos) * 100) : 0;
    return `📱 **Adopción de Pedidos QR en Mesas (${scopeLabel}):**\n\n• **Pedidos por QR en Mesa:** ${kpis.pedidosQrMesa} (${fmt(kpis.ventasQrMesa)} · ${pctQr}% del ingreso filtrado)\n• **Total En Mesa (QR + Bot):** ${kpis.countMesa} pedido(s) · ${fmt(kpis.ventasMesa)}\n• **Estado actual del salón:** ${kpis.mesasOcupadas}/${kpis.mesasTotales} mesas ocupadas o reservadas\n\n💡 **Recomendación:** Imprime el código QR desde *Mesas → QR Mesa* y colócalo visible en cada mesa para acelerar la rotación sin esperar al mesero.`;
  }

  if (lower.includes("reserva") || lower.includes("comensal") || lower.includes("ocupaci")) {
    return `📅 **Ocupación de Mesas y Reservas del Local (${data.restaurantName}):**\n\n• **Mesas ocupadas/reservadas ahora:** ${kpis.mesasOcupadas}/${kpis.mesasTotales}\n• **Reservas en período:** ${kpis.reservasPeriodo} (${kpis.reservasConfirmadas} confirmadas/completadas)\n• **Comensales proyectados:** ${kpis.comensalesReservados} persona(s) · **Hoy:** ${kpis.reservasHoy}\n• **Ventas En Mesa:** ${fmt(kpis.ventasMesa)} (${kpis.countMesa} pedido(s))\n\n💡 **Operación:** El encargado del local gestiona mesas y reservas desde \`/cocina/local\`, manteniendo al día la disponibilidad para el bot.`;
  }

  if (
    lower.includes("oculta") ||
    lower.includes("compar") ||
    lower.includes("sede") ||
    lower.includes("domicilio") ||
    lower.includes("mesa") ||
    lower.includes("recoger") ||
    lower.includes("servicio") ||
    lower.includes("caja") ||
    lower.includes("arqueo")
  ) {
    return `💰 **Comparativo Cocina Oculta vs Local Físico (${scopeLabel}):**\n\n• **Cocina Oculta (Domicilios):** ${fmt(kpis.ventasOculta)} (${kpis.pedidosOculta} pedido(s) · ${kpis.activosOculta} activos)\n• **Cocina Local (En Mesa + Recoger):** ${fmt(kpis.ventasLocal)} (${kpis.pedidosLocal} pedido(s) · ${kpis.activosLocal} activos)\n  - En Mesa: ${fmt(kpis.ventasMesa)} (${kpis.countMesa}) · Para Recoger: ${fmt(kpis.ventasRecoger)} (${kpis.countRecoger})\n  - De los cuales por **QR en Mesa**: ${kpis.pedidosQrMesa} pedido(s) (${fmt(kpis.ventasQrMesa)})\n• **Cancelados:** ${kpis.canceladosCount} (${fmt(kpis.canceladosTotal)})\n• **Ingreso Neto:** ${fmt(kpis.ingresosNetos)}\n\n💡 **Tip Contable:** Exporta el Libro Diario desde *Contabilidad y Caja* filtrando por sede (\`Cocina Oculta\` o \`Local\`) para cuadrar cada caja por separado.`;
  }

  if (
    lower.includes("canal") ||
    lower.includes("whatsapp") ||
    lower.includes("instagram") ||
    lower.includes("messenger") ||
    lower.includes("telegram") ||
    lower.includes("redes")
  ) {
    const lines = data.socialChannels.map(
      (c) =>
        `• **${c.label}:** ${c.channel === "qr_mesa" ? `${c.orders} pedido(s) QR` : `${c.conversations} chat(s), ${c.orders} pedido(s)`} · ${fmt(c.revenue)} (${c.percentRevenue}%)`,
    );
    return `💬 **Rendimiento por Canal de Origen (${scopeLabel}):**\n\n${lines.join("\n")}\n\n💡 **Recomendación:** Impulsa combos de domicilio en WhatsApp/Instagram para Cocina Oculta y promueve la carta QR en las mesas del local.`;
  }

  if (
    lower.includes("plato") ||
    lower.includes("menu") ||
    lower.includes("menú") ||
    lower.includes("rentab") ||
    lower.includes("vendid") ||
    lower.includes("agotad")
  ) {
    const topStr =
      data.topDishes.length > 0
        ? data.topDishes
            .slice(0, 5)
            .map((d, i) => `${i + 1}. **${d.name}** (${d.category}) — ${d.units} und. · ${fmt(d.revenue)}`)
            .join("\n")
        : "Aún no hay pedidos suficientes para calcular el ranking de platos.";
    const stockNote =
      data.alerts.outOfStockCount > 0
        ? `\n\n⚠️ **Productos agotados (${data.alerts.outOfStockCount}):** ${data.alerts.outOfStockNames.join(", ")}. Actualiza disponibilidad en Menú.`
        : "\n\n✅ Todo el menú está disponible actualmente.";
    return `🍽️ **Rentabilidad de Menú (${scopeLabel}):**\n\n${topStr}${stockNote}\n\n💡 **Sugerencia:** Agrega bebidas o acompañamientos sugeridos tanto en la carta QR de mesas como en el prompt del agente de WhatsApp.`;
  }

  if (lower.includes("ticket") || lower.includes("subir") || lower.includes("conversi") || lower.includes("mejorar")) {
    return `📈 **Plan para Incrementar Conversión y Ticket Promedio:**\n\n• **Ticket Promedio Actual:** ${fmt(kpis.ticketPromedio)}\n• **Tasa de Conversión Bot:** ${kpis.tasaConversion}% (${kpis.conversacionesPeriodo} chats)\n• **Pedidos QR en Mesas:** ${kpis.pedidosQrMesa} (${fmt(kpis.ventasQrMesa)})\n\n**Acciones inmediatas:**\n1. Activa upselling automático en *Ajustes del Agente* (papas + bebida).\n2. Coloca QRs visibles en las ${kpis.mesasTotales} mesas para pedidos adicionales sin fricción.\n3. Revisa los **${kpis.ticketsAbiertos} ticket(s) abierto(s)** en Chats.`;
  }

  if (lower.includes("costo") || lower.includes("ia") || lower.includes("token") || lower.includes("gasto")) {
    return `🤖 **Eficiencia y Costo del Agente IA:**\n\n• **Respuestas generadas por el bot:** ${kpis.mensajesBotPeriodo}\n• **Costo estimado LLM en período:** $${kpis.costoIaUsd.toFixed(4)} USD\n• **Ingresos consolidados en período:** ${fmt(kpis.ingresosNetos)}\n\n💡 El sistema atiende 24/7 redes sociales y además recibe comandas directas por QR en mesas sin costo extra de tokens.`;
  }

  return `📊 **Balance Gerencial · ${scopeLabel} (${data.restaurantName}):**\n\n• **Ingresos Netos:** ${fmt(kpis.ingresosNetos)} (Hoy: ${fmt(kpis.ventasHoy)})\n• **Cocina Oculta (Domicilios):** ${fmt(kpis.ventasOculta)} (${kpis.pedidosOculta} ped. · ${kpis.activosOculta} activos)\n• **Cocina Local (Mesas & Recoger):** ${fmt(kpis.ventasLocal)} (${kpis.pedidosLocal} ped. · ${kpis.activosLocal} activos)\n• **Pedidos QR en Mesas:** ${kpis.pedidosQrMesa} (${fmt(kpis.ventasQrMesa)})\n• **Mesas & Reservas:** ${kpis.mesasOcupadas}/${kpis.mesasTotales} ocupadas · ${kpis.reservasPeriodo} reserva(s)\n• **Ticket Promedio:** ${fmt(kpis.ticketPromedio)} · **Conversión Bot:** ${kpis.tasaConversion}%\n• **Costo LLM estimado:** $${kpis.costoIaUsd.toFixed(4)} USD\n\n¿Sobre qué sede o indicador deseas profundizar (Cocina Oculta vs Local, QR en mesas, canales sociales o rentabilidad)?`;
}

function buildAnalyticsSnapshot(data: AiAnalyticsData) {
  const fmt = (v: number) => formatMoneyCop(v, data.currency);
  return {
    restaurante: data.restaurantName,
    modelo_operativo:
      "Opción B Dual: Cocina Oculta (Domicilios) + Local Físico (QR en Mesas, Mesero y Para Recoger) con pantallas KDS separadas",
    filtro_sede_activo: data.kitchenFilter,
    moneda: data.currency,
    periodo: data.period,
    kpis: {
      ingresos_netos: fmt(data.kpis.ingresosNetos),
      ventas_hoy: fmt(data.kpis.ventasHoy),
      cocina_oculta_ingresos: fmt(data.kpis.ventasOculta),
      cocina_oculta_pedidos: data.kpis.pedidosOculta,
      cocina_oculta_activos: data.kpis.activosOculta,
      cocina_local_ingresos: fmt(data.kpis.ventasLocal),
      cocina_local_pedidos: data.kpis.pedidosLocal,
      cocina_local_activos: data.kpis.activosLocal,
      pedidos_qr_mesa: data.kpis.pedidosQrMesa,
      ingresos_qr_mesa: fmt(data.kpis.ventasQrMesa),
      pedidos_cancelados: data.kpis.canceladosCount,
      ticket_promedio: fmt(data.kpis.ticketPromedio),
      mesas_ocupadas: `${data.kpis.mesasOcupadas}/${data.kpis.mesasTotales}`,
      reservas_periodo: data.kpis.reservasPeriodo,
      comensales_reservados: data.kpis.comensalesReservados,
      conversaciones_periodo: data.kpis.conversacionesPeriodo,
      tasa_conversion_pct: data.kpis.tasaConversion,
      mensajes_bot: data.kpis.mensajesBotPeriodo,
      costo_llm_usd: Number(data.kpis.costoIaUsd.toFixed(4)),
      tickets_abiertos: data.kpis.ticketsAbiertos,
    },
    canales_origen: data.socialChannels.map((c) => ({
      canal: c.label,
      chats: c.conversations,
      pedidos: c.orders,
      ingresos: fmt(c.revenue),
    })),
    modalidades_y_sede: data.serviceChannels.map((s) => ({
      tipo: s.name,
      pedidos: s.orders,
      ingresos: fmt(s.amount),
      participacion_pct: s.percent,
    })),
    top_platos: data.topDishes.slice(0, 6).map((d) => ({
      plato: d.name,
      categoria: d.category,
      unidades: d.units,
      ingresos: fmt(d.revenue),
    })),
    platos_agotados: data.alerts.outOfStockNames,
  };
}

export function buildDefaultRecommendations(data: AiAnalyticsData): AiInsightRecommendation[] {
  const fmt = (v: number) => formatMoneyCop(v, data.currency);
  const topChannel = [...data.socialChannels].sort(
    (a, b) => b.revenue - a.revenue || b.conversations - a.conversations || b.orders - a.orders,
  )[0];
  const topChannelSummary =
    topChannel && (topChannel.conversations > 0 || topChannel.orders > 0)
      ? `${topChannel.label} lidera con ${topChannel.orders} pedido(s) y ${fmt(topChannel.revenue)} (${topChannel.percentRevenue}%).`
      : "Aún no hay pedidos ni conversaciones registradas en este período. Conecta canales o prueba el QR en Mesas.";

  return [
    {
      title: "Desempeño por Canal de Origen",
      detail: topChannelSummary,
      tone: "blue",
    },
    {
      title: "Balance Cocina Oculta & Local",
      detail: `Cocina Oculta suma ${fmt(data.kpis.ventasOculta)} (${data.kpis.pedidosOculta} ped.) y Local suma ${fmt(data.kpis.ventasLocal)} (${data.kpis.pedidosLocal} ped. · ${data.kpis.pedidosQrMesa} por QR).`,
      tone: "amber",
    },
    {
      title: "Carta QR en Mesas & Venta Cruzada",
      detail: `Imprime los QR de tus ${data.kpis.mesasTotales} mesa(s) en Mesas → QR Mesa para recibir comandas directas en /cocina/local sin esperar al mesero.`,
      tone: "purple",
    },
  ];
}

export async function askAiConsultant(opts: {
  env: Env;
  db: Db;
  cfg: RestaurantConfig;
  message: string;
  history?: { role: string; content: string }[];
  period?: BiPeriod;
  kitchen?: BiKitchenFilter;
}): Promise<{ reply: string; source: "llm" | "fallback"; provider: "deepseek"; model: string }> {
  const data = await computeAiAnalytics(
    opts.db,
    opts.cfg,
    opts.period ?? "all",
    opts.kitchen ?? "all",
    Date.now(),
    opts.env,
  );

  // Exclusivamente DeepSeek para todo Análisis IA (OpenAI queda reservado solo al chat del agente)
  const deepseek = createDeepSeekAnalyticsModel(opts.env, {
    model: opts.cfg.deepseekModel,
    apiKey: opts.cfg.deepseekApiKey,
  });

  if (!deepseek.configured) {
    return {
      reply: buildDeterministicConsultantReply(opts.message, data),
      source: "fallback",
      provider: "deepseek",
      model: deepseek.modelId,
    };
  }

  const snapshot = buildAnalyticsSnapshot(data);
  const systemPrompt = `Eres el Consultor IA & Auditor BI (impulsado por DeepSeek) de ${data.restaurantName}, operado en modo dual:
- Cocina Oculta (/cocina/oculta): prepara pedidos a domicilio captados por WhatsApp, Instagram, Messenger, Telegram y Web.
- Local Físico (/cocina/local): prepara pedidos en mesa (vía QR en mesa o bot) y para recoger, y administra mesas y reservas.
Responde en español de forma clara, ejecutiva, accionable y concisa (máximo 180 palabras), usando viñetas cuando ayude.
Basate EXCLUSIVAMENTE en los datos reales del restaurante proporcionados abajo.

DATOS EN VIVO DEL RESTAURANTE:
${JSON.stringify(snapshot, null, 2)}`;

  const cleanHistory = (opts.history ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-6)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 1200) }));

  try {
    const res = await generateText({
      model: deepseek.model,
      system: systemPrompt,
      messages: [...cleanHistory, { role: "user", content: opts.message }],
    });
    const text = res.text?.trim();
    if (text) {
      return {
        reply: text,
        source: "llm",
        provider: "deepseek",
        model: deepseek.modelId,
      };
    }
  } catch {
    // Si falla la red o cuota de DeepSeek, caemos al cálculo determinístico sobre D1 (sin tocar OpenAI)
  }

  return {
    reply: buildDeterministicConsultantReply(opts.message, data),
    source: "fallback",
    provider: "deepseek",
    model: deepseek.modelId,
  };
}

export async function generateDeepSeekInsights(opts: {
  env: Env;
  db: Db;
  cfg: RestaurantConfig;
  period?: BiPeriod;
  kitchen?: BiKitchenFilter;
}): Promise<{
  recommendations: AiInsightRecommendation[];
  summaryReply: string;
  source: "llm" | "fallback";
  provider: "deepseek";
  model: string;
}> {
  const data = await computeAiAnalytics(
    opts.db,
    opts.cfg,
    opts.period ?? "all",
    opts.kitchen ?? "all",
    Date.now(),
    opts.env,
  );
  const deepseek = createDeepSeekAnalyticsModel(opts.env, {
    model: opts.cfg.deepseekModel,
    apiKey: opts.cfg.deepseekApiKey,
  });

  const fallbackRecs = buildDefaultRecommendations(data);
  const fallbackReply = buildDeterministicConsultantReply(
    "Hazme un balance contable y diagnóstico gerencial comparando Cocina Oculta y el Local Físico.",
    data,
  );

  if (!deepseek.configured) {
    return {
      recommendations: fallbackRecs,
      summaryReply: fallbackReply,
      source: "fallback",
      provider: "deepseek",
      model: deepseek.modelId,
    };
  }

  const snapshot = buildAnalyticsSnapshot(data);
  const prompt = `Analiza los datos reales del restaurante y devuelve ÚNICAMENTE un objeto JSON válido (sin bloques markdown) con esta forma exacta:
{
  "recommendations": [
    { "title": "Título corto 1", "detail": "Acción concreta basada en cifras reales (máx 140 caracteres)", "tone": "blue" },
    { "title": "Título corto 2", "detail": "Acción concreta sobre Cocina Oculta vs Local (máx 140 caracteres)", "tone": "amber" },
    { "title": "Título corto 3", "detail": "Acción concreta sobre QR en mesas o menú (máx 140 caracteres)", "tone": "purple" }
  ],
  "summaryReply": "Diagnóstico ejecutivo en español (máx 140 palabras) con cifras reales del snapshot."
}

SNAPSHOT:
${JSON.stringify(snapshot)}`;

  try {
    const res = await generateText({
      model: deepseek.model,
      prompt,
    });
    const raw = (res.text ?? "").trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(raw) as {
      recommendations?: { title?: string; detail?: string; tone?: string }[];
      summaryReply?: string;
    };
    const tones: ("blue" | "amber" | "purple")[] = ["blue", "amber", "purple"];
    const recs: AiInsightRecommendation[] = Array.isArray(parsed.recommendations)
      ? parsed.recommendations
          .slice(0, 3)
          .map((r, idx) => ({
            title: String(r.title || fallbackRecs[idx]?.title || "Recomendación").slice(0, 60),
            detail: String(r.detail || fallbackRecs[idx]?.detail || "").slice(0, 220),
            tone: r.tone === "blue" || r.tone === "amber" || r.tone === "purple" ? r.tone : tones[idx % 3],
          }))
      : fallbackRecs;

    if (recs.length > 0 && parsed.summaryReply?.trim()) {
      return {
        recommendations: recs,
        summaryReply: parsed.summaryReply.trim(),
        source: "llm",
        provider: "deepseek",
        model: deepseek.modelId,
      };
    }
  } catch {
    // Fallback determinístico sin usar OpenAI
  }

  return {
    recommendations: fallbackRecs,
    summaryReply: fallbackReply,
    source: "fallback",
    provider: "deepseek",
    model: deepseek.modelId,
  };
}
