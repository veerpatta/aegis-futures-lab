import { experimentPool } from "@/lib/experiment/store-pg";
import { forwardPass } from "./forward-pass";
forwardPass(experimentPool(), process.env.GITHUB_SHA ?? null)
  .catch((e) => console.log(`Time machine filter (forward): skipped this pass: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`))
  .finally(async () => {
    // Reuse the scheduled post-learner step. The lab only writes its own
    // isolated tables. Even a module load failure cannot fail the engine.
    if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_REF === "refs/heads/main" &&
        process.env.GITHUB_WORKFLOW === "signal-engine" && process.env.AEGIS_PAPER_LAB !== "off") {
      try {
        const { publishLab } = await import("../session-lab/publish");
        const lab = await publishLab(experimentPool(), process.env.GITHUB_SHA ?? "unavailable");
        if (lab) console.log("Paper lab published", lab.edges.length, "closed trades", lab.trial.status);
      } catch (error) {
        console.warn("::warning::Paper lab skipped this pass", (error as {code?:string})?.code ?? "unavailable");
      }
    }
    await experimentPool().end().catch(() => {});
  });
