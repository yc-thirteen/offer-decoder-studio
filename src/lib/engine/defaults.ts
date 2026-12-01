/** Explicit election states. Waiting periods describe the transition; totals are ongoing annual illustrations. */
import type { Elections, EmployerDefaults, HealthPlan, Offer, Profile } from "./types";
export const WAIVED_PLAN_ID = "__waived__";
export const UNKNOWN_PLAN_ID = "__unknown__";
export function legacyDefaults(offer: Offer): EmployerDefaults {
  return {
    medical: "plan",
    outsideCoverage: "unknown",
    outsideAnnualCost: null,
    hsaElectionRequired: false,
    hsaActive: false,
    retirementEnrollment: offer.retirement.defaultEmployeePct > 0 ? "automatic" : "none",
    retirementDelay: "",
    coverageDelay: "",
    dental: "unknown",
    vision: "unknown",
    sourceTermIds: [],
  };
}
export function healthElection(
  offer: Offer,
  profile: Profile,
  e: Elections,
): {
  plan: HealthPlan | null;
  premium: number;
  employeeHsa: number;
  employerHsa: number;
  medicalCost: number | null;
  hsaUnknown: boolean;
  issues: string[];
} {
  const rules = offer.defaults;
  const waived = e.planId === WAIVED_PLAN_ID || e.planId === UNKNOWN_PLAN_ID;
  const issues: string[] = [];
  if (rules && e.defaultMode && rules.retirementEnrollment === "unknown")
    issues.push(
      "Confirm whether retirement enrollment is automatic; the no-action retirement rate is unresolved.",
    );
  if (waived) {
    if (!rules) throw new Error("Confirm the medical coverage election.");
    const medicalCost =
      e.planId === UNKNOWN_PLAN_ID
        ? null
        : rules.outsideCoverage === "uninsured"
          ? profile.expectedMedicalSpend
          : rules.outsideCoverage === "other"
            ? rules.outsideAnnualCost
            : null;
    if (e.planId === UNKNOWN_PLAN_ID)
      issues.push("The no-action medical election is unknown. Confirm the employer default.");
    if (medicalCost === null)
      issues.push(
        "Confirm coverage outside this employer and its annual premiums plus medical bills, or confirm that you would be uninsured.",
      );
    if (e.employeeHsa > 0)
      throw new Error(
        "An employer plan must be HSA-eligible and the HSA active for payroll HSA contributions.",
      );
    return {
      plan: null,
      premium: 0,
      employeeHsa: 0,
      employerHsa: 0,
      medicalCost,
      hsaUnknown: false,
      issues,
    };
  }
  const plan = offer.healthPlans.find((p) => p.id === e.planId);
  if (!plan) throw new Error(`Choose one of this offer's health plans (no plan "${e.planId}").`);
  const active = e.hsaActive === null ? null : (e.hsaActive ?? !rules);
  let employerHsa = plan.hsaEligible ? plan.employerHsa : 0;
  let hsaUnknown = false;
  if (rules && employerHsa > 0 && active !== true) {
    if (rules.hsaElectionRequired === true && active === false) employerHsa = 0;
    else if (rules.hsaElectionRequired !== false) {
      employerHsa = 0;
      hsaUnknown = true;
      issues.push(
        "Confirm the HSA election requirement and whether the account is active; unconfirmed employer funding is excluded.",
      );
    }
  }

  const employeeHsa = plan.hsaEligible && active ? e.employeeHsa : 0;
  if (plan.hsaEligible && !active && e.employeeHsa > 0)
    throw new Error("Activate the HSA election before contributing through payroll.");
  return {
    plan,
    premium: plan.premium,
    employeeHsa,
    employerHsa,
    medicalCost: null,
    hsaUnknown,
    issues,
  };
}
export function defaultCallouts(offer: Offer): string[] {
  const d = offer.defaults;
  if (!d) return [];
  const lines: string[] = [];
  if (d.medical === "waived")
    lines.push(
      "Medical coverage is waived if you make no election. Confirm any other coverage; waived coverage is not free insurance.",
    );
  if (d.medical === "unknown") lines.push("The medical default needs confirmation.");
  if (d.coverageDelay)
    lines.push(
      `Coverage begins: ${d.coverageDelay}. Waiting-period costs are outside the ongoing annual illustration.`,
    );
  if (d.hsaElectionRequired && d.hsaActive !== true)
    lines.push(
      "An active HSA election is required for employer funding, even when your own contribution is $0.",
    );
  if (d.retirementEnrollment === "none")
    lines.push(
      "There is no automatic retirement enrollment. Your contribution remains 0% until you elect one.",
    );
  if (d.retirementEnrollment === "automatic")
    lines.push(
      d.retirementDelay
        ? `Retirement initially stays at 0%; automatic enrollment becomes ${offer.retirement.defaultEmployeePct}% after ${d.retirementDelay}. Annual totals show the ongoing rate.`
        : `Automatic retirement enrollment: ${offer.retirement.defaultEmployeePct}%.`,
    );
  for (const name of ["dental", "vision"] as const)
    if (d[name] !== "unknown")
      lines.push(
        `${name === "dental" ? "Dental" : "Vision"} is ${d[name]} by default. Its costs and benefits are not valued here.`,
      );
  return lines;
}

export function medicalElectionCost(calc: import("./types").CalcResult): number | null {
  return calc.medicalCostUnknown || calc.hsaFundingUnknown
    ? null
    : Math.round((calc.healthPremium + calc.expectedOutOfPocket - calc.employerHsa) * 100) / 100;
}
