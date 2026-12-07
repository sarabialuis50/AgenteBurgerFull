import { Db } from "./client";
import { timingSafeEqual } from "../channels/crypto";
import { sanitizePermissions, type AdminSessionUser } from "../admin/permissions";

export interface AdminUserRow {
  id: string;
  username: string;
  display_name: string;
  role_label: string;
  password_salt: string;
  password_hash: string;
  permissions_json: string;
  active: number;
  created_at: number;
  updated_at: number;
}

const CREATE_ADMIN_USERS_SQL = `CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role_label TEXT NOT NULL DEFAULT 'Operador',
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`;

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export async function hashPassword(
  password: string,
  saltHex?: string,
): Promise<{ saltHex: string; hashHex: string }> {
  const saltBytes = saltHex
    ? hexToBytes(saltHex)
    : crypto.getRandomValues(new Uint8Array(16));
  const usedSaltHex = saltHex ?? bytesToHex(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: 100_000,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );
  return {
    saltHex: usedSaltHex,
    hashHex: bytesToHex(new Uint8Array(derived)),
  };
}

export async function verifyPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
): Promise<boolean> {
  if (!password || !saltHex || !expectedHashHex) return false;
  const { hashHex } = await hashPassword(password, saltHex);
  return timingSafeEqual(hashHex, expectedHashHex);
}

export function parseUserPermissions(row: Pick<AdminUserRow, "permissions_json">): string[] {
  try {
    return sanitizePermissions(JSON.parse(row.permissions_json));
  } catch {
    return [];
  }
}

export function toSessionUser(row: AdminUserRow): AdminSessionUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    roleLabel: row.role_label || "Operador",
    isSuperAdmin: false,
    permissions: parseUserPermissions(row),
  };
}

export class AdminUsersRepo {
  constructor(private readonly db: Db) {}

  async ensureTable(): Promise<void> {
    await this.db.run(CREATE_ADMIN_USERS_SQL);
  }

  async listAll(): Promise<AdminUserRow[]> {
    await this.ensureTable();
    return this.db.all<AdminUserRow>(
      "SELECT * FROM admin_users ORDER BY created_at DESC, username ASC",
    );
  }

  async getById(id: string): Promise<AdminUserRow | null> {
    await this.ensureTable();
    return this.db.first<AdminUserRow>("SELECT * FROM admin_users WHERE id = ?", [id]);
  }

  async getByUsername(username: string): Promise<AdminUserRow | null> {
    await this.ensureTable();
    const clean = username.trim().toLowerCase();
    if (!clean) return null;
    return this.db.first<AdminUserRow>("SELECT * FROM admin_users WHERE username = ?", [clean]);
  }

  async create(input: {
    username: string;
    displayName: string;
    roleLabel?: string;
    password: string;
    permissions: string[];
    active?: boolean;
  }): Promise<AdminUserRow> {
    await this.ensureTable();
    const username = input.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      throw new Error(
        "El usuario debe tener entre 3 y 32 caracteres (solo letras minúsculas, números, ., _ o -).",
      );
    }
    if (username === "admin") {
      throw new Error('El nombre "admin" está reservado para el Super Admin.');
    }
    const displayName = input.displayName.trim();
    if (!displayName) {
      throw new Error("El nombre completo es obligatorio.");
    }
    if (!input.password || input.password.length < 4) {
      throw new Error("La contraseña debe tener al menos 4 caracteres.");
    }
    const existing = await this.getByUsername(username);
    if (existing) {
      throw new Error(`Ya existe un usuario registrado como "${username}".`);
    }

    const { saltHex, hashHex } = await hashPassword(input.password);
    const id = crypto.randomUUID();
    const now = Date.now();
    const perms = sanitizePermissions(input.permissions);
    const row: AdminUserRow = {
      id,
      username,
      display_name: displayName,
      role_label: (input.roleLabel ?? "Operador").trim() || "Operador",
      password_salt: saltHex,
      password_hash: hashHex,
      permissions_json: JSON.stringify(perms),
      active: input.active === false ? 0 : 1,
      created_at: now,
      updated_at: now,
    };

    await this.db.run(
      `INSERT INTO admin_users
       (id, username, display_name, role_label, password_salt, password_hash, permissions_json, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.username,
        row.display_name,
        row.role_label,
        row.password_salt,
        row.password_hash,
        row.permissions_json,
        row.active,
        row.created_at,
        row.updated_at,
      ],
    );
    return row;
  }

  async update(
    id: string,
    input: {
      displayName: string;
      roleLabel?: string;
      password?: string;
      permissions: string[];
      active?: boolean;
    },
  ): Promise<void> {
    await this.ensureTable();
    const current = await this.getById(id);
    if (!current) throw new Error("Usuario no encontrado.");

    const displayName = input.displayName.trim();
    if (!displayName) {
      throw new Error("El nombre completo es obligatorio.");
    }

    let saltHex = current.password_salt;
    let hashHex = current.password_hash;
    const newPass = input.password ?? "";
    if (newPass.length > 0) {
      if (newPass.length < 4) {
        throw new Error("La nueva contraseña debe tener al menos 4 caracteres.");
      }
      const hashed = await hashPassword(newPass);
      saltHex = hashed.saltHex;
      hashHex = hashed.hashHex;
    }

    const perms = sanitizePermissions(input.permissions);
    await this.db.run(
      `UPDATE admin_users
       SET display_name = ?, role_label = ?, password_salt = ?, password_hash = ?, permissions_json = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      [
        displayName,
        (input.roleLabel ?? current.role_label).trim() || "Operador",
        saltHex,
        hashHex,
        JSON.stringify(perms),
        input.active !== undefined ? (input.active ? 1 : 0) : current.active,
        Date.now(),
        id,
      ],
    );
  }

  async toggleActive(id: string): Promise<number> {
    await this.ensureTable();
    const current = await this.getById(id);
    if (!current) throw new Error("Usuario no encontrado.");
    const next = current.active === 1 ? 0 : 1;
    await this.db.run("UPDATE admin_users SET active = ?, updated_at = ? WHERE id = ?", [
      next,
      Date.now(),
      id,
    ]);
    return next;
  }

  async remove(id: string): Promise<void> {
    await this.ensureTable();
    await this.db.run("DELETE FROM admin_users WHERE id = ?", [id]);
  }

  async verifyCredentials(username: string, password: string): Promise<AdminUserRow | null> {
    const user = await this.getByUsername(username);
    if (!user || user.active !== 1) return null;
    const ok = await verifyPassword(password, user.password_salt, user.password_hash);
    return ok ? user : null;
  }
}
