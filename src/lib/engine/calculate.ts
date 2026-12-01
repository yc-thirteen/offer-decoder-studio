/**
 * The full pay calculation and bottom line for one offer under one set of elections
 * (Lecture 4B, plus 7A/7B for employer money). Mirrors calculate() and
 * default_elections() in harness/reference/engine.py. Dollar outputs are rounded to
 * cents exactly like engine.py's r2().
 */
import { LIMIT_401K } from "./constants";
import { jobTaxes } from "./jobTax";
import { retirementTaxRate } from "./taxImpact";
import { outOfPocket } from "./health";
import { employee401kDollars, employerMatch, retirementFunding } from "./retirement";
import { WAIVED_PLAN_ID, UNKNOWN_PLAN_ID, healthElection } from "./defaults";
import { bonusFunding, selectedBonuses } from "./bonuses";
import { federalMarginalRate } from "./tax";
import type {
  CalcResult,
  ComparisonScenario,
  Elections,
  HealthPlan,
  Offer,
  Profile,
} from "./types";

/** Round to cents, nudged like engine.py's r2 so .xx5 edges round the same way. */
export function r2(x: number): number {
  return Math.round((x + 1e-9) * 100) / 100;
}

/** Spouse's wages count only when filing jointly. */
export function otherWages(profile: Profile): number {
  return profile.filingStatus === "mfj" ? (profile.otherHouseholdWages ?? 0) : 0;
}

/** What you get if you elect nothing: default plan, default %, traditional, no HSA. */
export function defaultElections(offer: Offer): Elections {
  return {
    planId:
      offer.defaults?.medical === "waived"
        ? WAIVED_PLAN_ID
        : offer.defaults?.medical === "unknown"
          ? UNKNOWN_PLAN_ID
          : offer.defaultPlanId,
    employeePct:
      offer.defaults?.retirementEnrollment === "none" ||
      offer.defaults?.retirementEnrollment === "unknown"
        ? 0
        : offer.retirement.defaultEmployeePct,
    accountType: "traditional",
    employeeHsa: 0,
    ...(offer.defaults || offer.bonuses
      ? { hsaActive: offer.defaults ? offer.defaults.hsaActive : true, defaultMode: true }
      : {}),
  };
}

/** The elected plan; throws a directive message if the id is not one of the offer's plans. */
export function findPlan(offer: Offer, planId: string): HealthPlan {
  const plan = offer.healthPlans.find((p) => p.id === planId);
  if (!plan) throw new Error(`Choose one of this offer's health plans (no plan "${planId}").`);
  return plan;
}

function calculateCore(
  offer: Offer,
  profile: Profile,
  elections: Elections,
  scenario: ComparisonScenario,
  withBonuses: boolean,
): CalcResult {
  const status = profile.filingStatus;
  const selected = withBonuses
    ? selectedBonuses(offer, elections, scenario)
    : { items: [], issues: [] };
  const bonusGross = selected.items.reduce((sum, a) => sum + a.gross, 0);
  const bonusEmployee = selected.items.reduce((sum, a) => sum + a.employee, 0);
  const sal = offer.salary + bonusGross;
  const other = otherWages(profile);
  const health = healthElection(offer, profile, elections);
  const plan = health.plan;

  const salaryK = employee401kDollars(offer, elections.employeePct);
  const k = salaryK + bonusEmployee;
  const funding =
    selected.items.length || (withBonuses && offer.bonuses)
      ? bonusFunding(offer, salaryK, selected.items)
      : offer.retirement.contributions
        ? retirementFunding(offer, k)
        : undefined;
  if (funding?.exceedsLimit)
    throw new Error(
      "Employee and employer funding exceed the annual additions limit. Confirm the plan's allocation rules or lower employee contributions.",
    );
  const trad = elections.accountType === "traditional" ? k : 0;
  const hsaEmp = health.employeeHsa;
  // Section 125: premium + employee HSA are pre-tax for income AND payroll tax.
  const sec125 = health.premium + hsaEmp;
  // A traditional 401(k) is pre-tax for income tax only.
  const fedWages = sal - trad - sec125;
  const taxes = jobTaxes(offer, profile, {
    grossPay: sal,
    traditional401k: trad,
    healthPremium: health.premium,
    employeeHsa: hsaEmp,
  });
  const { federal: fed, socialSecurity: ss, medicare, state } = taxes;

  const net = sal - k - health.premium - hsaEmp - taxes.total;
  const match = funding?.match ?? employerMatch(offer, k);
  const employer = funding?.baseline ?? match;
  const eHsa = health.employerHsa;
  const expectedOop = plan
    ? outOfPocket(plan, profile.expectedMedicalSpend)
    : (health.medicalCost ?? 0);
  const savings = k + employer + hsaEmp + eHsa;
  // Traditional dollars and the match are taxed on withdrawal (7B slide 7); Roth and HSA are not.
  const savingsAfterTax =
    (trad + employer) * (1 - retirementTaxRate(profile)) + (k - trad) + hsaEmp + eHsa;

  return {
    planId: elections.planId,
    employeePct: elections.employeePct,
    accountType: elections.accountType,
    grossPay: r2(sal),
    employee401k: r2(k),
    hitsLimit401k: (offer.salary * elections.employeePct) / 100 > LIMIT_401K,
    traditional401k: r2(trad),
    roth401k: r2(k - trad),
    healthPremium: r2(health.premium),
    employeeHsa: r2(hsaEmp),
    federalIncomeTax: r2(fed),
    socialSecurity: r2(ss),
    medicare: r2(medicare),
    stateIncomeTax: r2(state),
    ...(offer.localTax ? { localIncomeTax: r2(taxes.local) } : {}),
    ...(profile.retirementTaxRate !== undefined
      ? { assumedRetirementTaxRate: profile.retirementTaxRate }
      : {}),
    netPay: r2(net),
    netPayPerPaycheck: r2(offer.payPeriods > 0 ? net / offer.payPeriods : net),
    employerMatch: r2(match),
    ...(funding ? { retirementFunding: funding } : {}),
    employerHsa: r2(eHsa),
    savingsInYourName: r2(savings),
    savingsAfterFutureTax: r2(savingsAfterTax),
    expectedOutOfPocket: r2(expectedOop),
    bottomLine: r2(net + savingsAfterTax - expectedOop),
    federalMarginalRate: federalMarginalRate(fedWages, other, status),
    federalAverageRateOnJob: r2(sal > 0 ? (fed / sal) * 100 : 0),
    ...(offer.defaults || offer.bonuses
      ? {
          estimateIssues: [
            ...new Set([...health.issues, ...selected.issues, ...(funding?.issues ?? [])]),
          ],
          medicalCostUnknown: !plan && health.medicalCost === null,
          cashPayUnknown:
            elections.planId === UNKNOWN_PLAN_ID ||
            !!(elections.defaultMode && offer.defaults?.retirementEnrollment === "unknown"),
          hsaFundingUnknown: health.hsaUnknown,
        }
      : {}),
  };
}

/** Regular salary and bonus taxes use the same wage calculation and shared annual limits. */
export function calculate(
  offer: Offer,
  profile: Profile,
  elections: Elections,
  scenario: ComparisonScenario = {},
): CalcResult {
  const regular = calculateCore(offer, profile, elections, scenario, false);
  if (!offer.bonuses) return regular;
  const result = calculateCore(offer, profile, elections, scenario, true);
  const selected = selectedBonuses(offer, elections, scenario);
  const annual = scenario.includeSigning
    ? calculateCore(offer, profile, elections, {}, true)
    : result;
  const fullFunding = result.retirementFunding!,
    annualFunding = annual.retirementFunding!;
  const delta = (a: number | null, b: number | null) =>
    a === null || b === null ? null : r2(Math.max(0, a - b));
  const oneTimeFunding = {
    ...fullFunding,
    components: fullFunding.components.map((c, i) => ({
      ...c,
      baseline: delta(c.baseline, annualFunding.components[i]!.baseline),
      min: delta(c.min, annualFunding.components[i]!.min),
      max: delta(c.max, annualFunding.components[i]!.max),
    })),
    fixed: r2(Math.max(0, fullFunding.fixed - annualFunding.fixed)),
    match: r2(Math.max(0, fullFunding.match - annualFunding.match)),
    baseline: r2(Math.max(0, fullFunding.baseline - annualFunding.baseline)),
  };
  return {
    ...result,
    regularPay: regular,
    bonuses: {
      items: selected.items.map((a) => ({
        id: a.bonus.id,
        name: a.bonus.name,
        kind: a.bonus.kind,
        gross: r2(a.gross),
        employee401k: r2(a.employee),
        atRisk: a.bonus.certainty === "at_risk",
      })),
      gross: r2(selected.items.reduce((s, a) => s + a.gross, 0)),
      employee401k: r2(selected.items.reduce((s, a) => s + a.employee, 0)),
      incrementalNetPay: r2(result.netPay - regular.netPay),
      incrementalBottomLine: r2(result.bottomLine - regular.bottomLine),
      regularNetPay: regular.netPay,
      regularEmployee401k: regular.employee401k,
      regularEmployerFunding: regular.retirementFunding?.baseline ?? regular.employerMatch,
      annualFunding,
      oneTimeFunding,
      joining: !!scenario.includeSigning,
      atRiskIncluded: selected.items.some((a) => a.bonus.certainty === "at_risk"),
    },
  };
}
