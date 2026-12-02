import { LIMIT_401K, RETIREMENT_TAX_RATE } from "./constants";
import { jobTaxes, type JobTaxes, type TaxDollars } from "./jobTax";
import type { CalcResult, Offer, Profile } from "./types";

/** One shared assumption for suggested account type and every after-future-tax total. */
export function retirementTaxRate(profile: Profile): number {
  return profile.retirementTaxRate ?? RETIREMENT_TAX_RATE;
}

export function taxDifference(before: JobTaxes, after: JobTaxes): JobTaxes {
  return {
    federal: after.federal - before.federal,
    state: after.state - before.state,
    local: after.local - before.local,
    socialSecurity: after.socialSecurity - before.socialSecurity,
    medicare: after.medicare - before.medicare,
    total: after.total - before.total,
  };
}

/** $1,000 extra wages, holding all deductions and other compensation fixed. */
export function raiseTaxImpact(
  offer: Offer,
  profile: Profile,
  dollars: TaxDollars,
  amount = 1000,
): JobTaxes {
  return taxDifference(
    jobTaxes(offer, profile, dollars),
    jobTaxes(offer, profile, { ...dollars, grossPay: dollars.grossPay + amount }),
  );
}

/** Tax avoided by the actual payroll HSA contribution, including payroll caps/addbacks. */
export function hsaTaxSavings(offer: Offer, profile: Profile, dollars: TaxDollars): JobTaxes {
  return taxDifference(
    jobTaxes(offer, profile, dollars),
    jobTaxes(offer, profile, { ...dollars, employeeHsa: 0 }),
  );
}

export interface RothComparison {
  contribution: number;
  taxSavings: JobTaxes;
  breakEvenRate: number | null;
  futureRate: number;
  /** Same take-home cost, employee-only tax illustration, before investment growth. */
  currentCost: number;
  traditionalAfterTax: number;
  rothAtSameCost: number | null;
  suggested: "traditional" | "roth";
  tied: boolean;
}

/** Compare the same employee contribution under both tax treatments; FICA is unchanged. */
export function rothComparison(
  offer: Offer,
  profile: Profile,
  calc: Pick<CalcResult, "employee401k" | "grossPay" | "healthPremium" | "employeeHsa">,
): RothComparison {
  const contribution = calc.employee401k;
  const dollars = { ...calc, traditional401k: contribution };
  const taxSavings = taxDifference(
    jobTaxes(offer, profile, dollars),
    jobTaxes(offer, profile, { ...dollars, traditional401k: 0 }),
  );
  const futureRate = retirementTaxRate(profile);
  const breakEvenRate = contribution > 0 ? taxSavings.total / contribution : null;
  const currentCost = contribution - taxSavings.total;
  const traditionalAfterTax = contribution * (1 - futureRate);
  const tied = Math.abs(traditionalAfterTax - currentCost) < 0.005;
  return {
    contribution,
    taxSavings,
    breakEvenRate,
    futureRate,
    currentCost,
    traditionalAfterTax,
    // A deduction/exemption cliff can make relief exceed the contribution itself.
    // Never describe a negative or over-limit amount as a feasible Roth contribution.
    rothAtSameCost: currentCost >= 0 && currentCost <= LIMIT_401K ? currentCost : null,
    tied,
    suggested:
      offer.retirement.rothAvailable && !tied && futureRate > (breakEvenRate ?? 1)
        ? "roth"
        : "traditional",
  };
}
