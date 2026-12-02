import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/bonus-defaults-expected.json";
import {
  calculate,
  calculateMonthlyPlan,
  defaultElections,
  recommend,
  projectCalcVesting,
  runOffer,
  medicalElectionCost,
  validateElections,
  type Offer,
  type Profile,
  type Elections,
} from "./index";
const profile = oracle.profile as Profile;
const cases = oracle.cases.map((c) => ({
  ...c,
  offer: c.offer as Offer,
  elections: c.elections as Elections,
}));
const offer = () => structuredClone(cases[0]!.offer);
function subset(actual: unknown, expected: unknown) {
  if (typeof expected === "number") {
    expect(actual).toBeTypeOf("number");
    expect(actual as number).toBeCloseTo(expected, 2);
  } else if (expected && typeof expected === "object")
    for (const [k, v] of Object.entries(expected))
      subset((actual as Record<string, unknown>)[k], v);
  else expect(actual).toEqual(expected);
}
describe("independent bonus/default Python oracle", () => {
  for (const c of cases)
    it(c.id, () => subset(calculate(c.offer, profile, c.elections, c.scenario), c.expected));
});
describe("bonus and no-action invariants", () => {
  it("keeps joining cash out of the ongoing annual and monthly salary figures", () => {
    const o = offer(),
      e = cases[1]!.elections;
    const annual = calculate(o, profile, e),
      joining = calculate(o, profile, e, { includeSigning: true });
    expect(annual.grossPay).toBe(100000);
    expect(joining.grossPay).toBe(105000);
    const budget = {
      livingExpenses: 2000,
      minimumDebtPayments: 0,
      cashSavings: 100,
      useHsaForMedical: false,
    };
    expect(calculateMonthlyPlan(joining, budget)).toEqual(calculateMonthlyPlan(annual, budget));
    expect(joining.regularPay!.netPay).toBe(annual.regularPay!.netPay);
    expect(joining.bonuses!.incrementalNetPay).toBeGreaterThan(0);
  });
  it("counts one-time matching and fixed employer deposits once in accumulated vesting", () => {
    const o = offer(),
      e = cases[1]!.elections;
    const c = calculate(o, profile, e, { includeSigning: true });
    const projection = projectCalcVesting(o, c);
    expect(projection.rows.map((r) => r.fundedMin)).toEqual([6825, 13325, 19825]);
    expect(projection.rows.map((r) => r.atRiskMin)).toEqual([5460, 7995, 7930]);
  });
  it("separates before-enrollment deferrals from true-up policy", () => {
    const noTrue = cases.find((c) => c.id === "joining-default-before-enrollment")!,
      yesTrue = cases.find((c) => c.id === "default-with-true-up")!;
    const a = calculate(noTrue.offer, profile, defaultElections(noTrue.offer), {
      includeSigning: true,
    });
    const b = calculate(yesTrue.offer, profile, defaultElections(yesTrue.offer), {
      includeSigning: true,
    });
    expect(a.bonuses!.employee401k).toBe(0);
    expect(a.retirementFunding!.match).toBe(2000);
    expect(b.retirementFunding!.match).toBe(2100);
  });
  it("does not invent bonus funding for unknown matching rules", () => {
    const o = offer();
    o.bonuses![0]!.employerRules["match"]!.matchMethod = "unknown";
    const c = calculate(o, profile, cases[1]!.elections, { includeSigning: true });
    expect(c.retirementFunding!.match).toBe(2000);
    expect(c.estimateIssues!.join(" ")).toMatch(/unknown/);
    expect(c.retirementFunding!.components.find((c) => c.id === "match")!.max).toBeNull();
  });
  it("keeps per-payment matching unknown when compensation-cap allocation matters", () => {
    const test = cases.find((c) => c.id === "bonus-compensation-cap")!;
    const calc = calculate(test.offer, profile, test.elections, test.scenario);
    expect(calc.retirementFunding!.components.find((c) => c.kind === "match")!.baseline).toBeNull();
    expect(calc.estimateIssues!.join(" ")).toMatch(/compensation cap binds/);
  });
  it("validates salary-plus-bonus employee caps without guessing payment order", () => {
    const o = offer();
    o.bonuses![0]!.amount = 100000;
    o.bonuses![0]!.employeePct = 25;
    expect(() => calculate(o, profile, cases[1]!.elections, { includeSigning: true })).toThrow(
      /employee limit/,
    );
    expect(
      validateElections(o, profile, cases[1]!.elections, { includeSigning: true }).employeePct,
    ).toMatch(/employee limit/);
    o.bonuses![0]!.employeePct = 0;
    o.retirement.contributions![0] = {
      ...o.retirement.contributions![0]!,
      kind: "fixed",
      ratePct: 100,
      annualDollars: 0,
      additionalRatePct: 0,
      threshold: "none",
      thresholdAmount: null,
    };
    expect(() => calculate(o, profile, cases[1]!.elections, { includeSigning: true })).toThrow(
      /annual additions limit/,
    );
  });
  it("never adds alternative performance-year targets to one annual award", () => {
    const o = offer(),
      b = {
        ...o.bonuses![0]!,
        kind: "recurring" as const,
        name: "Annual award",
        award: "2026",
        id: "a",
      };
    o.bonuses = [b, { ...structuredClone(b), id: "b", award: "2027" }];
    expect(() => calculate(o, profile, cases[1]!.elections)).toThrow(/select one performance-year/);
    o.bonuses[1]!.included = false;
    expect(calculate(o, profile, cases[1]!.elections).bonuses!.items).toHaveLength(1);
  });
  it("earns an election-required HSA deposit with an active $0 election", () => {
    const o = offer(),
      d = defaultElections(o);
    expect(calculate(o, profile, d).employerHsa).toBe(0);
    expect(calculate(o, profile, { ...d, hsaActive: true }).employerHsa).toBe(800);
    const r = recommend(o, { ...profile, hasEmergencyFund: false });
    expect(r.employeeHsa).toBe(0);
    expect(r.hsaActive).toBe(true);
    expect(calculate(o, profile, r).employerHsa).toBe(800);
    expect(medicalElectionCost(calculate(o, profile, d))).toBe(3200);
    expect(medicalElectionCost(calculate(o, profile, { ...d, hsaActive: true }))).toBe(2400);
  });
  it("keeps an unknown HSA requirement distinct from a forfeited deposit", () => {
    const o = offer();
    o.defaults!.hsaElectionRequired = null;
    const c = calculate(o, profile, defaultElections(o));
    expect(c.hsaFundingUnknown).toBe(true);
    expect(c.employerHsa).toBe(0);
    expect(medicalElectionCost(c)).toBeNull();
    o.defaults!.hsaElectionRequired = true;
    o.defaults!.hsaActive = null;
    expect(calculate(o, profile, defaultElections(o)).hsaFundingUnknown).toBe(true);
  });
  it("allows a waived default without inventing insurance or suppressing the elected option", () => {
    const o = offer();
    o.defaults!.medical = "waived";
    const r = runOffer(o, profile);
    expect(r.default.healthPremium).toBe(0);
    expect(r.default.medicalCostUnknown).toBe(true);
    expect(r.recommended.planId).toBe("hdhp");
    const m = calculateMonthlyPlan(r.default, {
      livingExpenses: 0,
      minimumDebtPayments: 0,
      cashSavings: 0,
      useHsaForMedical: false,
    });
    expect(m.remaining).toBeNull();
    expect(m.complete).toBe(false);
    o.defaults!.outsideCoverage = "uninsured";
    const uninsured = calculate(o, profile, defaultElections(o));
    expect(uninsured.expectedOutOfPocket).toBe(2000);
    expect(uninsured.employerHsa).toBe(0);
  });
});
