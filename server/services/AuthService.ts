import crypto from "node:crypto";
import { promisify } from "node:util";
import type { Pool } from "pg";

interface UserRow { id: string; password_hash: string; role: "admin"; }
const scrypt = promisify(crypto.scrypt);

export class AuthService {
  constructor(private readonly pool: Pool) {}

  async authenticate(email: string, password: string): Promise<{ userId: string; token: string } | undefined> {
    const result = await this.pool.query<UserRow>("SELECT id, password_hash, role FROM users WHERE email = $1", [email.toLowerCase()]);
    const user = result.rows[0];
    if (!user || user.role !== "admin" || !(await verifyPassword(user.password_hash, password))) return undefined;
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashToken(token);
    await this.pool.query(
      "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '12 hours')",
      [user.id, tokenHash],
    );
    return { userId: user.id, token };
  }

  async getSession(token: string | undefined): Promise<{ userId: string } | undefined> {
    if (!token) return undefined;
    const result = await this.pool.query<{ user_id: string }>(
      "SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()",
      [hashToken(token)],
    );
    const row = result.rows[0];
    return row ? { userId: row.user_id } : undefined;
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  }

  async bootstrapAdmin(email: string | undefined, password: string | undefined): Promise<void> {
    if (!email || !password) return;
    const existing = await this.pool.query("SELECT 1 FROM users WHERE email = $1", [email.toLowerCase()]);
    if (existing.rowCount) return;
    const passwordHash = await hashPassword(password);
    await this.pool.query("INSERT INTO users (email, password_hash) VALUES ($1, $2)", [email.toLowerCase(), passwordHash]);
  }
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64) as Buffer;
  return `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const [algorithm, saltValue, hashValue] = stored.split("$");
  if (algorithm !== "scrypt" || !saltValue || !hashValue) return false;
  const expected = Buffer.from(hashValue, "base64url");
  const actual = await scrypt(password, Buffer.from(saltValue, "base64url"), expected.length) as Buffer;
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
