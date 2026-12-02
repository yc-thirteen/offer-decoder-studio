/** Bonus selection and contribution ledger. No calendar-year or payroll-date forecasts. */
import {
  LIMIT_401K,
  RETIREMENT_ANNUAL_ADDITIONS_LIMIT,
  RETIREMENT_COMPENSATION_LIMIT,
} from "./constants";
import {
  componentFunding,
  contributionBasis,
  retirementContributions,
  retirementFunding,
  tierMatch,
} from "./retirement";
import type { Bonus, ComparisonScenario, Elections, Offer, RetirementFunding } from "./types";
const cents = (n: number) => Math.round((n + 1e-9) * 100) / 100;
export function bonusAmount(offer: Offer, bonus: Bonus) {
  return bonus.unit === "percent" ? (offer.salary * bonus.amount) / 100 : bonus.amount;
}
export function bonusRuleIssues(bonuses: Bonus[]): string[] {
  const issues: string[] = [],
    ids = new Set<string>();
  for (const b of bonuses) {
    if (!b.id || ids.has(b.id)) issues.push("Bonus IDs must be unique.");
    ids.add(b.id);
    if (
      !b.name.trim() ||
      !Number.isFinite(b.amount) ||
      b.amount < 0 ||
      !Number.isFinite(b.employeePct) ||
      b.employeePct < 0 ||
      b.employeePct > 100
    )
      issues.push(`${b.name || "Bonus"}: confirm the amount and contribution percentage.`);
  }
  return issues;
}
export function selectedBonuses(offer: Offer, e: Elections, scenario: ComparisonScenario = {}) {
  const invalid = bonusRuleIssues(offer.bonuses ?? []);
  if (invalid.length) throw new Error(invalid.join(" "));
  const issues: string[] = [];
  const annualAwards = (offer.bonuses ?? []).filter(
    (b) => b.included && b.kind === "recurring" && b.award.trim(),
  );
  for (const b of annualAwards)
    if (
      annualAwards.some(
        (other) =>
          other.id !== b.id &&
          other.name.trim().toLowerCase() === b.name.trim().toLowerCase() &&
          other.award !== b.award,
      )
    )
      throw new Error(
        `${b.name}: select one performance-year award for the annual illustration; different years are not added together.`,
      );
  const items: { bonus: Bonus; gross: number; employee: number }[] = [];
  for (const b of offer.bonuses ?? []) {
    if (
      !b.included ||
      (b.kind === "signing" && !scenario.includeSigning) ||
      b.eligibility === "ineligible"
    )
      continue;
    if (b.certainty === "unknown" || b.eligibility === "unknown") {
      issues.push(
        `${b.name}: confirm guarantee status and eligibility before including its value.`,
      );
      continue;
    }
    const gross = bonusAmount(offer, b);
    let pct = b.employeePct;
    if (e.defaultMode) {
      if (
        offer.defaults?.retirementEnrollment === "none" ||
        b.defaultTiming === "before_enrollment"
      )
        pct = 0;
      else if (b.defaultTiming === "after_enrollment") pct = e.employeePct;
      else if (e.employeePct > 0) {
        pct = 0;
        issues.push(
          `${b.name}: confirm whether payment occurs before automatic enrollment; bonus deferrals are not assumed.`,
        );
      }
    }
    if (b.employeeEligible === false) pct = 0;
    if (b.employeeEligible === null && pct > 0) {
      issues.push(
        `${b.name}: confirm whether this bonus is eligible for employee retirement contributions.`,
      );
      pct = 0;
    }
    items.push({ bonus: b, gross, employee: (gross * pct) / 100 });
  }
  return { items, issues };
}
export function bonusFunding(
  offer: Offer,
  salaryEmployee: number,
  awards: ReturnType<typeof selectedBonuses>["items"],
): RetirementFunding {
  const base = retirementFunding(offer, salaryEmployee);
  const issues = [...base.issues];
  const components = retirementContributions(offer).map((c, i) => {
    const f = { ...base.components[i]!, issues: [...base.components[i]!.issues] };
    const b = contributionBasis(offer, c);
    if (c.eligibility === "ineligible" || (c.kind === "match" && !c.tiers.length)) return f;
    let eligibleGross = 0,
      eligibleEmployee = 0,
      separateMatch = 0,
      potentialGross = 0,
      unknown = false;
    const methods = new Set<string>();
    for (const a of awards) {
      if (a.gross === 0) continue;
      const rule = a.bonus.employerRules[c.id];
      if (rule?.eligibility !== "ineligible") potentialGross += a.gross;
      if (!rule || rule.eligibility === "unknown") {
        unknown = true;
        continue;
      }
      if (rule.eligibility === "ineligible") continue;
      const available =
        b === null ? 0 : Math.max(0, RETIREMENT_COMPENSATION_LIMIT - b - eligibleGross);
      const gross = Math.min(a.gross, available);
      if (c.kind === "match") {
        methods.add(rule.matchMethod);
        if (rule.matchMethod === "unknown") {
          unknown = true;
          continue;
        }
        if (rule.matchMethod === "separate") separateMatch += tierMatch(c.tiers, gross, a.employee);
      }
      eligibleGross += gross;
      eligibleEmployee += a.employee;
    }
    if (methods.size > 1) {
      unknown = true;
      issues.push(`${c.name}: use one confirmed bonus matching method for this plan.`);
    }
    const rawBasis = c.basis === "salary" ? offer.salary : c.eligibleCompensation;
    const allocationUnknown =
      c.kind === "match" &&
      potentialGross > 0 &&
      rawBasis !== null &&
      rawBasis + potentialGross > RETIREMENT_COMPENSATION_LIMIT &&
      !(methods.size === 1 && methods.has("annual_true_up") && !unknown);
    if (allocationUnknown) {
      unknown = true;
      f.baseline = null;
      f.issues.push(
        `${c.name}: the compensation cap binds. Confirm salary/bonus payment allocation for per-payment matching; this component's funding is unknown.`,
      );
    }
    if (unknown) {
      f.issues.push(
        `${c.name}: bonus eligibility or matching/true-up terms are unknown; unconfirmed extra funding is excluded.`,
      );
      f.min = null;
      f.max = null;
    }
    if (
      !allocationUnknown &&
      b !== null &&
      eligibleGross > 0 &&
      c.eligibility === "eligible" &&
      (c.kind !== "match" || methods.size === 1)
    ) {
      const effective = {
        ...c,
        basis: "eligible" as const,
        eligibleCompensation: b + eligibleGross,
      };
      const next = componentFunding(offer, effective, salaryEmployee + eligibleEmployee);
      const delta =
        c.kind === "match" && methods.has("separate") && methods.size === 1
          ? separateMatch
          : (next.baseline ?? 0) - (f.baseline ?? 0);
      f.baseline = cents((f.baseline ?? 0) + delta);
      if (!unknown) {
        f.min = next.min === null ? null : c.kind === "match" ? f.baseline : next.min;
        f.max = next.max === null ? null : c.kind === "match" ? f.baseline : next.max;
      }
    }
    issues.push(...f.issues);
    return f;
  });
  const sum = (kind: "fixed" | "match") =>
    cents(components.filter((c) => c.kind === kind).reduce((s, c) => s + (c.baseline ?? 0), 0));
  const range = (key: "min" | "max") =>
    components.filter((c) => c.kind === "discretionary").some((c) => c[key] === null)
      ? null
      : cents(
          components.filter((c) => c.kind === "discretionary").reduce((s, c) => s + c[key]!, 0),
        );
  const fixed = sum("fixed"),
    match = sum("match"),
    baseline = cents(fixed + match);
  const employee = salaryEmployee + awards.reduce((s, a) => s + a.employee, 0);
  const annualAdditionLimit = Math.min(
    RETIREMENT_ANNUAL_ADDITIONS_LIMIT,
    offer.salary + awards.reduce((s, a) => s + a.gross, 0),
  );
  const exceedsLimit = employee + baseline > annualAdditionLimit + 0.001;
  if (employee > LIMIT_401K + 0.001)
    throw new Error(
      "Salary and bonus retirement contributions exceed the $24,500 employee limit. Lower the salary or bonus contribution; no payment-order allocation is assumed.",
    );
  if (exceedsLimit)
    throw new Error(
      "Salary, bonus, and employer contributions exceed the combined annual additions limit. Confirm the allocation or lower contributions.",
    );
  let discretionaryMin = range("min"),
    discretionaryMax = range("max");
  if (
    discretionaryMax !== null &&
    employee + baseline + discretionaryMax > annualAdditionLimit + 0.001
  ) {
    discretionaryMax = null;
    if (
      discretionaryMin !== null &&
      employee + baseline + discretionaryMin > annualAdditionLimit + 0.001
    )
      discretionaryMin = null;
    issues.push(
      "Discretionary funding could exceed the combined limit; its available range needs confirmation.",
    );
  }
  return {
    components,
    fixed,
    match,
    baseline,
    discretionaryMin,
    discretionaryMax,
    complete: !issues.length,
    issues: [...new Set(issues)],
    annualAdditionLimit,
    exceedsLimit,
  };
}
