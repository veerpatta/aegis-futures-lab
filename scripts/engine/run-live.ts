/** Manual legacy CLI. Never import this entry point in Workers or tests. */
import { createClient } from "@/lib/neon/server";
import { escapeHtml } from "./alerts";
import { sendTelegram } from "./notify";
import { runSourcePass } from "./source-pass";

runSourcePass().catch(async (err) => {
  console.error(err);
  const message = String(err instanceof Error ? err.message : err);
  try {
    await createClient().from("engine_runs").insert({
      status: "error",
      symbols: ["MES", "MNQ"],
      source: process.env.GITHUB_ACTIONS ? "github-actions" : "local",
      message: message.slice(0, 500),
    });
  } catch {
    /* best effort */
  }
  await sendTelegram(`⚠️ Engine run failed: ${escapeHtml(message.slice(0, 200))}`); // never throws
  process.exit(1);
});
