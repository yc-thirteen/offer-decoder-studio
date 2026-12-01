import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/retirement-expected.json";
import {
  calculate,
  calculateMonthlyPlan,
  defaultElections,
  newHireHistory,
  projectVesting,
  recommend,
  retirementFunding,
  retirementFundingCurve,
  retirementRuleIssues,
  runOffer,
  runCase,
  solveRetirementTarget,
  validateElections,
  blankMonthlyBudget,
  type Offer,
  type Profile,
  type RetirementContribution,
} from "./index";

const profile: Profile = {
  filingStatus: "single",
  otherHouseholdWages: 0,
  coverage: "self",
  expectedMedicalSpend: 0,
  hasEmergencyFund: true,
  hasHighInterestDebt: false,
  hasDependents: false,
  age: 30,
  currentSavings: 0,
};
const cases = oracle.cases.map((c) => ({ ...c, offer: c.offer as Offer }));
const offer = () => structuredClone(cases[0]!.offer);
function numericSubset(actual: unknown, expected: unknown) {
  if (typeof expected === "number") {
    expect(actual).toBeTypeOf("number");
    expect(actual as number).toBeCloseTo(expected, 2);
  } else if (Array.isArray(expected)) {
    expect(actual).toHaveLength(expected.length);
    expected.forEach((v, i) => numericSubset((actual as unknown[])[i], v));
  } else if (expected && typeof expected === "object")
    for (const [k, v] of Object.entries(expected))
      numericSubset((actual as Record<string, unknown>)[k], v);
  else expect(actual).toEqual(expected);
}

describe("independent Python retirement oracle", () => {
  for (const c of cases)
    it(c.id, () => {
      const target = solveRetirementTarget(c.offer, c.ready);
      numericSubset(target, c.target);
      numericSubset(retirementFunding(c.offer, target.employeeDollars), c.funding);
      numericSubset(projectVesting(c.offer, target.employeeDollars).rows, c.projection);
      const elections = recommend(c.offer, { ...profile, hasEmergencyFund: c.ready });
      expect(elections.employeePct).toBe(target.employeePct);
    });
});

describe("retirement funding integration", () => {
  it("withholds engine winners when employer funding is unconfirmed", () => {
    const incomplete = offer();
    incomplete.retirement.contributions![0]!.eligibility = "unknown";
    const result = runCase({ id: "incomplete-funding", profile, offers: [incomplete, offer()] });
    expect(result.offers[0]!.default.retirementFunding?.complete).toBe(false);
    expect(result.winnerBy_default).toBe("");
    expect(result.winnerBy_recommended).toBe("");
  });
  it("4.5% fixed + 50% of first 4% needs 8.5% employee; 0–6% discretionary stays separate", () => {
    const o = offer(),
      r = runOffer(o, profile);
    expect(r.recommended.employeePct).toBe(8.5);
    expect(r.recommended.retirementFunding).toMatchObject({
      fixed: 4500,
      match: 2000,
      discretionaryMin: 0,
      discretionaryMax: 6000,
      baseline: 6500,
    });
    expect(r.retirementTarget).toMatchObject({ totalSavings: 15000, gap: 0, met: true });
    expect(
      r.vestingProjection!.rows.map((r) => [r.fundedMin, r.fundedMax, r.atRiskMin, r.atRiskMax]),
    ).toEqual([
      [6500, 12500, 5200, 10000],
      [13000, 25000, 7800, 15000],
      [19500, 37500, 7800, 15000],
    ]);
  });
  it("adds all baseline employer funding to savings, never to net pay or spending money", () => {
    const o = offer(),
      e = { ...defaultElections(o), employeePct: 8.5 };
    const calc = calculate(o, profile, e);
    const none = structuredClone(o);
    none.retirement.contributions = [];
    const without = calculate(none, profile, e);
    expect(calc.netPay).toBe(without.netPay);
    expect(calc.savingsInYourName - without.savingsInYourName).toBe(6500);
    expect(calc.bottomLine - without.bottomLine).toBeCloseTo(6500 * 0.85, 2);
    const monthly = calculateMonthlyPlan(calc, blankMonthlyBudget());
    expect(monthly.monthlyRetirement).toBe(1250);
    expect(monthly.retirementRate).toBe(15);
    expect(monthly.monthlyTakeHome).toBe(
      calculateMonthlyPlan(without, blankMonthlyBudget()).monthlyTakeHome,
    );
  });
  it("rejects a combined-limit violation without inventing how employer awards are clipped", () => {
    const o = cases.find((c) => c.id === "additions-cap")!.offer;
    expect(
      validateElections(o, profile, { ...defaultElections(o), employeePct: 8 }),
    ).toHaveProperty("employeePct");
    expect(() => calculate(o, profile, { ...defaultElections(o), employeePct: 8 })).toThrow(
      /annual additions limit/,
    );
  });
  it("keeps custom contribution percentages on the confirmed payroll increment", () => {
    const o = offer();
    o.retirement.contributionStepPct = 1;
    expect(
      validateElections(o, profile, { ...defaultElections(o), employeePct: 8.5 }).employeePct,
    ).toMatch(/increments of 1/);
    expect(
      validateElections(o, profile, { ...defaultElections(o), employeePct: 9 }),
    ).not.toHaveProperty("employeePct");
  });
  it("keeps missing rehire service unknown and never includes employee savings in forfeiture", () => {
    const o = offer();
    o.retirement.contributions = [o.retirement.contributions![0]!];
    o.retirement.contributions[0]!.history = {
      ...newHireHistory(),
      mode: "rehire",
      priorVestedPct: 40,
      creditedServiceYears: null,
    };
    expect(projectVesting(o, 8500).rows[0]!.atRiskMax).toBeNull();
    o.retirement.contributions[0]!.history = {
      ...newHireHistory(),
      mode: "rehire",
      priorVestedPct: 40,
      creditedServiceYears: 2,
      priorEmployerBalance: 20000,
    };
    expect(projectVesting(o, 8500).rows.map((r) => [r.atRiskMin, r.priorAtRisk])).toEqual([
      [1800, 8000],
      [1800, 4000],
      [0, 0],
    ]);
    expect(projectVesting(o, 0).rows).toEqual(projectVesting(o, 24500).rows);
  });
  it("validates malformed rules and refuses invalid payroll increments", () => {
    const o = offer();
    const bad = { ...o.retirement.contributions![0]!, ratePct: -1 } as RetirementContribution;
    expect(retirementRuleIssues([bad]).join(" ")).toMatch(/fixed contribution/);
    o.retirement.contributions = [bad];
    expect(() => retirementFunding(o, 0)).toThrow(/fixed contribution/);
    const valid = offer();
    valid.retirement.contributionStepPct = 0;
    expect(() => solveRetirementTarget(valid)).toThrow(/increment/);
  });
  it("plots fixed-only funding above zero and adds each distinct matching breakpoint", () => {
    const fixed = cases.find((c) => c.id === "fixed-only-dollars")!.offer;
    expect(retirementFundingCurve(fixed, [0, 5]).every((p) => p.funding.baseline === 4000)).toBe(
      true,
    );
    const multi = cases.find((c) => c.id === "tiered-distinct-bases")!.offer;
    const points = retirementFundingCurve(multi, [0, 10]);
    expect(points.map((p) => p.pct)).toEqual(
      expect.arrayContaining([2.5, (5 * 100000) / 120000, 6]),
    );
    expect(points[0]!.funding.baseline).toBe(2400);
  });
});
