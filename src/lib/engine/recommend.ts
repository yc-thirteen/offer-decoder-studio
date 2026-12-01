/**
 * Recommended elections (7B slide 43, the funds hierarchy). Mirrors recommend() in
 * harness/reference/engine.py.
 */
import { HSA_LIMIT, TARGET_SAVINGS_RATE } from "./constants";
import { rothComparison } from "./taxImpact";
import { calculate } from "./calculate";
import { employerHsaDeposit, recommendedPlan } from "./health";
import { matchCapPct, maxMatchPct, solveRetirementTarget } from "./retirement";
import type { ComparisonScenario, Elections, Offer, Profile } from "./types";

/** "Ready" to save past the match: an emergency fund and no high-interest debt. */
export function isReady(profile: Profile): boolean {
  return profile.hasEmergencyFund && !profile.hasHighInterestDebt;
}

/**
 * 1. Always at least the full match. 2. Not ready → stop at the match, no HSA.
 * 3. Ready → max(match cap, ceil(15 − match % at the cap)) and fill the HSA to the
 * tier limit minus the employer deposit. Employer defaults are only a comparison.
 * 4. Account type is conditional on current tax savings and the assumed future combined rate.
 */
export function recommend(
  offer: Offer,
  profile: Profile,
  scenario: ComparisonScenario = {},
): Elections {
  const plan = recommendedPlan(
    offer.healthPlans,
    profile.expectedMedicalSpend,
    profile.hasEmergencyFund,
  );
  const ready = isReady(profile);
  const cap = matchCapPct(offer);
  let pct = cap;
  if (ready) pct = Math.max(cap, Math.ceil(100 * TARGET_SAVINGS_RATE - maxMatchPct(offer) - 1e-9));
  if (offer.retirement.contributions || offer.bonuses)
    pct = solveRetirementTarget(offer, ready).employeePct;

  const employeeHsa =
    plan.hsaEligible && ready
      ? Math.max(0, HSA_LIMIT[profile.coverage] - employerHsaDeposit(plan))
      : 0;

  const probe = calculate(
    offer,
    profile,
    {
      planId: plan.id,
      employeePct: pct,
      accountType: "traditional",
      employeeHsa,
      ...(offer.defaults ? { hsaActive: true } : {}),
    },
    scenario,
  );
  const comparison = rothComparison(offer, profile, probe);
  return {
    planId: plan.id,
    employeePct: pct,
    accountType: comparison.suggested,
    employeeHsa,
    ...(offer.defaults || offer.bonuses ? { hsaActive: true, defaultMode: false } : {}),
  };
}
