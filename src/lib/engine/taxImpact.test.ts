import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/tax-roth-expected.json";
import bonusCases from "../../../harness/fixtures/bonus-defaults-expected.json";
import { SAMPLE_CASES, BLANK_PROFILE } from "@/state/decoderState";
import {
  jobTaxes,
  raiseTaxImpact,
  hsaTaxSavings,
  rothComparison,
  calculate,
  calculateMonthlyPlan,
  blankMonthlyBudget,
  type Offer,
  type LocalTax,
  type Profile,
} from "./index";

const base = SAMPLE_CASES[0]!.offers[0]!;

function close(got: unknown, expected: unknown) {
  if (typeof expected === "number") {
    expect(got).toBeCloseTo(expected, 7);
    return;
  }
  if (expected === null || typeof expected !== "object") {
    expect(got).toBe(expected);
    return;
  }
  expect(Object.keys(got as object).sort()).toEqual(Object.keys(expected).sort());
  for (const [key, value] of Object.entries(expected))
    close((got as Record<string, unknown>)[key], value);
}

describe("independent tax/Roth reference", () => {
  for (const c of oracle.cases) {
    it(c.id, () => {
      const { localTax, ...inputOffer } = c.offer;
      const offer: Offer = {
        ...base,
        ...inputOffer,
        state: c.offer.state as Offer["state"],
        retirement: { ...base.retirement, ...c.offer.retirement },
        ...(localTax ? { localTax: localTax as LocalTax } : {}),
      };
      const profile: Profile = {
        ...BLANK_PROFILE,
        ...c.profile,
        filingStatus: c.profile.filingStatus as Profile["filingStatus"],
      };
      close(jobTaxes(offer, profile, c.dollars), c.expected.taxes);
      close(raiseTaxImpact(offer, profile, c.dollars), c.expected.raiseTax);
      close(hsaTaxSavings(offer, profile, c.dollars), c.expected.hsaSavings);
      close(
        rothComparison(offer, profile, { ...c.dollars, employee401k: c.dollars.traditional401k }),
        c.expected.roth,
      );
    });
  }
});

describe("tax calculation integration", () => {
  const elections = {
    planId: base.healthPlans.find((p) => p.hsaEligible)!.id,
    employeePct: 10,
    accountType: "traditional" as const,
    employeeHsa: 2000,
  };
  it("deducts manual tax from take-home, per-paycheck, monthly affordability and bottom line", () => {
    const plain = calculate(base, BLANK_PROFILE, elections);
    const withLocal = calculate(
      { ...base, localTax: { rate: 0.032, basis: "federal_wages" } },
      BLANK_PROFILE,
      elections,
    );
    const local =
      0.032 * (plain.grossPay - plain.traditional401k - plain.healthPremium - plain.employeeHsa);
    expect(withLocal.localIncomeTax).toBeCloseTo(local, 2);
    expect(plain.netPay - withLocal.netPay).toBeCloseTo(local, 2);
    expect(plain.bottomLine - withLocal.bottomLine).toBeCloseTo(local, 2);
    expect(withLocal.netPayPerPaycheck).toBeCloseTo(withLocal.netPay / base.payPeriods, 2);
    expect(calculateMonthlyPlan(withLocal, blankMonthlyBudget()).monthlyTakeHome).toBeCloseTo(
      withLocal.netPay / 12,
      2,
    );
  });
  it("taxes selected bonus cash but keeps the regular monthly calculation separate", () => {
    const offer = structuredClone(
      bonusCases.cases.find((c) => c.id === "target-excluded")!.offer,
    ) as Offer;
    const e = {
      planId: offer.defaultPlanId,
      employeePct: 0,
      accountType: "traditional" as const,
      employeeHsa: 0,
      hsaActive: false,
      defaultMode: true,
    };
    const a = calculate(offer, BLANK_PROFILE, e, { includeSigning: true });
    const b = calculate({ ...offer, localTax: { rate: 0.03, basis: "gross" } }, BLANK_PROFILE, e, {
      includeSigning: true,
    });
    expect(b.localIncomeTax).toBe(b.grossPay * 0.03);
    expect(a.bonuses!.incrementalNetPay - b.bonuses!.incrementalNetPay).toBeCloseTo(
      a.bonuses!.gross * 0.03,
      2,
    );
    expect(a.regularPay!.netPay - b.regularPay!.netPay).toBeCloseTo(offer.salary * 0.03, 2);
  });
  it("uses the adjustable future rate for all traditional employee and employer funding", () => {
    const a = calculate(base, { ...BLANK_PROFILE, retirementTaxRate: 0 }, elections);
    const b = calculate(base, { ...BLANK_PROFILE, retirementTaxRate: 0.4 }, elections);
    expect(a.netPay).toBe(b.netPay);
    expect(a.savingsAfterFutureTax - b.savingsAfterFutureTax).toBeCloseTo(
      (a.employee401k + a.employerMatch) * 0.4,
      2,
    );
    expect(a.bottomLine - b.bottomLine).toBeCloseTo(
      a.savingsAfterFutureTax - b.savingsAfterFutureTax,
      2,
    );
  });
});
