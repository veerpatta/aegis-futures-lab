import { expect, it } from "vitest";
import { PAYOFF, RULE_HASH } from "@/lib/payoff-study/rules";
import { PREREG_V3 } from "@/lib/experiment/prereg";
import { EXP_RISK_V3 } from "@/lib/experiment/policy";

it("pins one offline variant, including the unchanged registered rules and all four comparisons", () => {
  expect(RULE_HASH).toBe("3b7c7257b24f694a8eca03d402c6f012f6b4b9c2a2e8aeec94f83d8ef1f1d25b");
  expect(PAYOFF).toMatchObject({ collect: false, promote: false, variants: 1, prereg: PREREG_V3, risk: EXP_RISK_V3 });
  expect(PAYOFF.family).toHaveLength(4);
});
