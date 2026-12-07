import { Db } from "./client";

export interface PaymentMethodRow {
  id: string;
  slug: string;
  name: string;
  account_label: string;
  account_number: string;
  holder_name: string;
  instructions: string;
  qr_data_url: string | null;
  enabled: number; // 1 | 0
  accent_color: string;
  sort: number;
  updated_at: number;
}

export interface PaymentMethodInput {
  name: string;
  accountLabel?: string;
  accountNumber?: string;
  holderName?: string;
  instructions?: string;
  qrDataUrl?: string | null;
  enabled?: boolean;
  accentColor?: string;
  sort?: number;
}

export const DEFAULT_COLOMBIA_PAYMENTS: Omit<PaymentMethodRow, "updated_at">[] = [
  {
    id: "pm-efectivo",
    slug: "efectivo",
    name: "Efectivo",
    account_label: "Modalidad / Cambio disponible",
    account_number: "Contra entrega o en caja",
    holder_name: "Domicilios y Local Físico",
    instructions: "Paga en efectivo al recibir tu domicilio o en la caja del local. Si necesitas cambio para un billete grande, indícanos de cuánto por este chat.",
    qr_data_url: null,
    enabled: 0,
    accent_color: "#16A34A",
    sort: 0,
  },
  {
    id: "pm-nequi",
    slug: "nequi",
    name: "Nequi",
    account_label: "Número Nequi",
    account_number: "",
    holder_name: "",
    instructions: "Transfiere a este número Nequi o escanea el código QR y envíanos el comprobante por este chat.",
    qr_data_url: null,
    enabled: 0,
    accent_color: "#DA0081",
    sort: 1,
  },
  {
    id: "pm-daviplata",
    slug: "daviplata",
    name: "Daviplata",
    account_label: "Número Daviplata",
    account_number: "",
    holder_name: "",
    instructions: "Transfiere a este número Daviplata o escanea el código QR y envíanos el comprobante.",
    qr_data_url: null,
    enabled: 0,
    accent_color: "#ED1C27",
    sort: 2,
  },
  {
    id: "pm-breb",
    slug: "breb",
    name: "Bre-B",
    account_label: "Llave Bre-B (celular, correo o código)",
    account_number: "",
    holder_name: "",
    instructions: "Paga al instante usando nuestra llave Bre-B o escanea el QR y compártenos el comprobante.",
    qr_data_url: null,
    enabled: 0,
    accent_color: "#00A859",
    sort: 3,
  },
  {
    id: "pm-ahorro",
    slug: "cuenta-ahorro",
    name: "Cuentas de Ahorro",
    account_label: "Banco y Número de cuenta",
    account_number: "",
    holder_name: "",
    instructions: "Realiza transferencia a la cuenta de ahorros indicada y envíanos el soporte de pago.",
    qr_data_url: null,
    enabled: 0,
    accent_color: "#2563EB",
    sort: 4,
  },
  {
    id: "pm-bold",
    slug: "bold",
    name: "Bold",
    account_label: "Link de pago / Datáfono Bold",
    account_number: "",
    holder_name: "",
    instructions: "Paga con tarjeta débito/crédito a través del link Bold o QR y compártenos el comprobante.",
    qr_data_url: null,
    enabled: 0,
    accent_color: "#FF2947",
    sort: 5,
  },
];

const MAX_QR_DATA_URL_LEN = 950_000; // ~700 KB binarios en base64

export function isValidQrDataUrl(dataUrl: string | null | undefined): boolean {
  if (!dataUrl) return true;
  if (dataUrl.length > MAX_QR_DATA_URL_LEN) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl.trim());
}

export function decodeDataUrl(
  dataUrl: string | null | undefined,
): { contentType: string; bytes: Uint8Array } | null {
  if (!dataUrl) return null;
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const contentType = m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase();
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { contentType, bytes };
}

function slugify(input: string): string {
  const base = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `medio-${Date.now().toString(36)}`;
}

export class PaymentsRepo {
  constructor(private readonly db: Db) {}

  async ensureDefaults(): Promise<void> {
    const row = await this.db.first<{ n: number; hasEfectivo: number; hasPaypal: number }>(
      `SELECT COUNT(*) as n,
              COALESCE(SUM(CASE WHEN id = 'pm-efectivo' THEN 1 ELSE 0 END), 0) as hasEfectivo,
              COALESCE(SUM(CASE WHEN id = 'pm-paypal' THEN 1 ELSE 0 END), 0) as hasPaypal
       FROM payment_methods`,
    );

    if ((row?.hasPaypal ?? 0) > 0) {
      await this.db.run("DELETE FROM payment_methods WHERE id = 'pm-paypal'");
    }

    if ((row?.n ?? 0) > 0 && (row?.hasEfectivo ?? 0) > 0) return;

    const now = Date.now();
    await this.db.batch(
      DEFAULT_COLOMBIA_PAYMENTS.map((p) => ({
        sql: `INSERT OR IGNORE INTO payment_methods
              (id, slug, name, account_label, account_number, holder_name, instructions, qr_data_url, enabled, accent_color, sort, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          p.id,
          p.slug,
          p.name,
          p.account_label,
          p.account_number,
          p.holder_name,
          p.instructions,
          p.qr_data_url,
          p.enabled,
          p.accent_color,
          p.sort,
          now,
        ],
      })),
    );
  }

  async listAll(): Promise<PaymentMethodRow[]> {
    return this.db.all<PaymentMethodRow>(
      "SELECT * FROM payment_methods ORDER BY sort ASC, name ASC",
    );
  }

  async listEnabled(): Promise<PaymentMethodRow[]> {
    return this.db.all<PaymentMethodRow>(
      "SELECT * FROM payment_methods WHERE enabled = 1 ORDER BY sort ASC, name ASC",
    );
  }

  async getById(id: string): Promise<PaymentMethodRow | null> {
    return this.db.first<PaymentMethodRow>(
      "SELECT * FROM payment_methods WHERE id = ?",
      [id],
    );
  }

  async getBySlug(slug: string): Promise<PaymentMethodRow | null> {
    return this.db.first<PaymentMethodRow>(
      "SELECT * FROM payment_methods WHERE slug = ?",
      [slug.trim().toLowerCase()],
    );
  }

  async create(input: PaymentMethodInput): Promise<PaymentMethodRow> {
    if (!isValidQrDataUrl(input.qrDataUrl)) {
      throw new Error("El código QR debe ser una imagen PNG, JPG o WebP menor a 700 KB.");
    }
    const id = crypto.randomUUID();
    const baseSlug = slugify(input.name);
    const existingSlug = await this.getBySlug(baseSlug);
    const slug = existingSlug ? `${baseSlug}-${id.slice(0, 4)}` : baseSlug;
    const now = Date.now();

    const row: PaymentMethodRow = {
      id,
      slug,
      name: input.name.trim(),
      account_label: (input.accountLabel ?? "Número / Cuenta").trim() || "Número / Cuenta",
      account_number: (input.accountNumber ?? "").trim(),
      holder_name: (input.holderName ?? "").trim(),
      instructions: (input.instructions ?? "").trim(),
      qr_data_url: input.qrDataUrl ?? null,
      enabled: input.enabled ? 1 : 0,
      accent_color: (input.accentColor ?? "#ea580c").trim() || "#ea580c",
      sort: input.sort ?? 50,
      updated_at: now,
    };

    await this.db.run(
      `INSERT INTO payment_methods
       (id, slug, name, account_label, account_number, holder_name, instructions, qr_data_url, enabled, accent_color, sort, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.slug,
        row.name,
        row.account_label,
        row.account_number,
        row.holder_name,
        row.instructions,
        row.qr_data_url,
        row.enabled,
        row.accent_color,
        row.sort,
        row.updated_at,
      ],
    );

    return row;
  }

  async update(id: string, input: Partial<PaymentMethodInput>): Promise<void> {
    const current = await this.getById(id);
    if (!current) return;
    if (input.qrDataUrl !== undefined && !isValidQrDataUrl(input.qrDataUrl)) {
      throw new Error("El código QR debe ser una imagen PNG, JPG o WebP menor a 700 KB.");
    }

    await this.db.run(
      `UPDATE payment_methods
       SET name = ?, account_label = ?, account_number = ?, holder_name = ?, instructions = ?, qr_data_url = ?, enabled = ?, accent_color = ?, sort = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.name !== undefined ? input.name.trim() : current.name,
        input.accountLabel !== undefined ? input.accountLabel.trim() : current.account_label,
        input.accountNumber !== undefined ? input.accountNumber.trim() : current.account_number,
        input.holderName !== undefined ? input.holderName.trim() : current.holder_name,
        input.instructions !== undefined ? input.instructions.trim() : current.instructions,
        input.qrDataUrl !== undefined ? (input.qrDataUrl || null) : current.qr_data_url,
        input.enabled !== undefined ? (input.enabled ? 1 : 0) : current.enabled,
        input.accentColor !== undefined ? input.accentColor.trim() : current.accent_color,
        input.sort !== undefined ? input.sort : current.sort,
        Date.now(),
        id,
      ],
    );
  }

  async toggleEnabled(id: string): Promise<number> {
    const current = await this.getById(id);
    if (!current) throw new Error("Medio de pago no encontrado");
    const next = current.enabled === 1 ? 0 : 1;
    await this.db.run(
      "UPDATE payment_methods SET enabled = ?, updated_at = ? WHERE id = ?",
      [next, Date.now(), id],
    );
    return next;
  }

  async remove(id: string): Promise<void> {
    await this.db.run("DELETE FROM payment_methods WHERE id = ?", [id]);
  }
}
