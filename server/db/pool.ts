import pg from "pg";
import type { AppConfig } from "../config";

export function createPool(config: AppConfig): pg.Pool {
  return new pg.Pool({
    connectionString: config.DATABASE_URL,
    ssl: config.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
}
