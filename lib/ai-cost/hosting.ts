// Even old activation flags or a configured key cannot authorize a hosted call.
export function hostedApp(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV === "production" || Boolean(env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL || env.CF_PAGES || env.NEXT_RUNTIME === "edge");
}
