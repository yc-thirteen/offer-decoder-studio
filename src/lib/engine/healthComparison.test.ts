import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/health-comparison-expected.json";
import {
  healthComparison,
  cheapestPlansAt,
  medicalScenarioCosts,
  planCost,
  recommendedPlan,
  worstCaseCost,
} from "./index";
import type { HealthPlan } from "./types";

function close(got: unknown, expected: unknown) {
  if (typeof expected === "number") {
    expect(got).toBeCloseTo(expected, 6);
    return;
  }
  if (expected === null || typeof expected !== "object") {
    expect(got).toBe(expected);
    return;
  }
  if (Array.isArray(expected)) {
    expect(Array.isArray(got)).toBe(true);
    expect((got as unknown[]).length).toBe(expected.length);
    expected.forEach((v, i) => close((got as unknown[])[i], v));
    return;
  }
  expect(Object.keys(got as object).sort()).toEqual(Object.keys(expected).sort());
  for (const [k, v] of Object.entries(expected)) close((got as Record<string, unknown>)[k], v);
}

describe("exact medical comparison reference", () => {
  for (const c of oracle.cases)
    it(c.id, () => {
      const plans: HealthPlan[] = c.plans;
      close(healthComparison(plans), c.expected);
      close(plans.map(worstCaseCost), c.worstCosts);
      for (const scenario of c.scenarios) {
        close(
          plans.map((p) => planCost(p, scenario.spend)),
          scenario.costs,
        );
        expect(cheapestPlansAt(plans, scenario.spend).planIds).toEqual(scenario.planIds);
        if (plans.length) {
          expect(scenario.planIds).toContain(recommendedPlan(plans, scenario.spend, true).id);
          expect(worstCaseCost(recommendedPlan(plans, scenario.spend, false))).toBe(
            Math.min(...c.worstCosts),
          );
        }
      }
    });
  it("reports two switches with an unbounded final range", () => {
    const c = oracle.cases.find((c) => c.id === "two-crossings")!;
    expect(healthComparison(c.plans)).toEqual({
      ranges: [
        { from: 0, to: 3000, planIds: ["hdhp"] },
        { from: 3000, to: 18000, planIds: ["ppo"] },
        { from: 18000, to: null, planIds: ["hdhp"] },
      ],
      ties: [
        { spend: 3000, planIds: ["hdhp", "ppo"] },
        { spend: 18000, planIds: ["hdhp", "ppo"] },
      ],
    });
    expect(medicalScenarioCosts(c.plans).map((s) => s.planIds)).toEqual([
      ["hdhp"],
      ["hdhp"],
      ["hdhp"],
    ]);
  });
  it("does not call expensive pairwise intersections a change in the cheapest plan", () => {
    const c = oracle.cases.find((c) => c.id === "expensive-crossings-hidden-by-third")!;
    expect(healthComparison(c.plans)).toEqual({
      ranges: [{ from: 0, to: null, planIds: ["third"] }],
      ties: [{ spend: 0, planIds: ["hdhp", "third"] }],
    });
  });
});
