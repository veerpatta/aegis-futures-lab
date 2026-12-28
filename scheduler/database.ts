import { Pool, type PoolClient } from "pg";

declare const __SCHEDULER_REVISION__: string;
export interface Event { scheduledTime: number; cron: string; noRetry(): void }
export interface Deployment {
  LEASE_USAGE?: string;
  CANARY_START?: string;
  CANARY_END?: string;
  ENABLED: string;
  BUILD_SHA: string;
  DATABASE_URL: string;
}

// node-postgres selects pg-cloudflare under the workerd export condition.
// A pooled URL is fine. Sockets and pools belong to exactly one invocation.
export async function database<T>(env: Deployment, role: "scheduler" | "watchdog", work: (c: PoolClient) => Promise<T>) {
  if (!/^[a-f0-9]{40}$/.test(env.BUILD_SHA) || env.BUILD_SHA !== __SCHEDULER_REVISION__) throw Error("Unpinned release");
  const url = new URL(env.DATABASE_URL);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.username !== "aegis_" + role ||
      !url.password || !url.hostname.endsWith(".neon.tech")) throw Error("Invalid scheduler database binding");
  // No connection-string override of TLS, query timeouts or socket host.
  const pool = new Pool({
    user: url.username, password: decodeURIComponent(url.password), host: url.hostname,
    port: Number(url.port || 5432), database: decodeURIComponent(url.pathname.slice(1)),
    max: 1, ssl: { rejectUnauthorized: true }, connectionTimeoutMillis: 8_000, query_timeout: 25_000,
  });
  pool.on("error", () => console.error("Scheduler connection closed"));
  try {
    const c = await pool.connect();
    try { return await work(c); }
    finally { c.release(true); }
  } finally { await pool.end(); }
}
