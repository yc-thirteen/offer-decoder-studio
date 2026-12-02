/**
 * Retirement: employer match and vesting (Lecture 7B). Pure functions, unrounded.
 * Mirrors match_cap_pct / employer_match / max_match_pct / vested_pct in
 * harness/reference/engine.py.
 */
import {
  LIMIT_401K,
  RETIREMENT_ANNUAL_ADDITIONS_LIMIT,
  RETIREMENT_COMPENSATION_LIMIT,
  SS_WAGE_CAP,
  TARGET_SAVINGS_RATE,
} from "./constants";
import type {
  Offer,
  Vesting,
  VestingHistory,
  RetirementContribution,
  ComponentFunding,
  RetirementFunding,
  RetirementTarget,
} from "./types";

/** Years of service reported on the vesting timeline (0–6). */
export const VESTING_YEARS = [0, 1, 2, 3, 4, 5, 6] as const;

/** Tiers sorted by their upper edge, so bands are cumulative from 0% of pay. */
function sortedTiers(offer: Offer) {
  return [...offer.retirement.match].sort((a, b) => a.upToPct - b.upToPct);
}

/**
 * Percent of salary you must put in to get the whole match: the highest tier edge.
 * 0 when the offer has no match.
 */
export function matchCapPct(offer: Offer): number {
  if (offer.retirement.contributions) {
    const dollars = requiredMatchDollars(offer);
    return offer.salary > 0 ? (dollars / offer.salary) * 100 : 0;
  }
  const tiers = offer.retirement.match;
  return tiers.length === 0 ? 0 : Math.max(...tiers.map((t) => t.upToPct));
}

/** Employee 401(k) dollars for a percent of salary, capped at the 24,500 limit. */
export function employee401kDollars(offer: Offer, employeePct: number): number {
  return Math.min((offer.salary * employeePct) / 100, LIMIT_401K);
}

/** True when the percent asks for more than the 24,500 limit (strictly above, as engine.py). */
export function hitsLimit401k(offer: Offer, employeePct: number): boolean {
  return (offer.salary * employeePct) / 100 > LIMIT_401K;
}

/**
 * Employer match dollars on the employee's actual (already capped) contribution.
 * Tiers are cumulative bands of pay: [{rate:1, upToPct:3}, {rate:0.5, upToPct:5}]
 * means 100% on the first 3% of pay and 50% on the next 2%.
 */
export function employerMatch(offer: Offer, employeeDollars: number): number {
  if (offer.retirement.contributions) return retirementFunding(offer, employeeDollars).match;
  const sal = offer.salary;
  if (sal <= 0) return 0;
  const pct = (100 * employeeDollars) / sal;
  let prev = 0;
  let m = 0;
  for (const t of sortedTiers(offer)) {
    const band = Math.max(0, Math.min(pct, t.upToPct) - prev);
    m += (t.rate * band * sal) / 100;
    prev = t.upToPct;
  }
  return m;
}

/** The whole match, in dollars: the match when you contribute exactly the cap %. */
export function fullMatchDollars(offer: Offer): number {
  if (offer.retirement.contributions)
    return retirementFunding(offer, requiredMatchDollars(offer)).match;
  return employerMatch(offer, (offer.salary * matchCapPct(offer)) / 100);
}

/** The whole match as a percent of salary (e.g. 4 for 100% of 3% + 50% of the next 2%). */
export function maxMatchPct(offer: Offer): number {
  if (offer.salary <= 0) return 0;
  return (100 * fullMatchDollars(offer)) / offer.salary;
}

/** Vested percent (0–100) of employer money after `years` of service. */
export function vestedPct(vesting: Vesting, years: number): number {
  switch (vesting.type) {
    case "immediate":
      return 100;
    case "cliff":
      return years >= vesting.years ? 100 : 0;
    case "graded": {
      let v = 0;
      for (const step of vesting.schedule) {
        if (years >= step.year) v = step.pct;
      }
      return v;
    }
  }
}

/** Vested percent at years 0–6, for the vesting timeline. */
export function vestedPctByYear(vesting: Vesting): number[] {
  return VESTING_YEARS.map((y) => vestedPct(vesting, y));
}

export function newHireHistory(): VestingHistory {
  return {
    mode: "new",
    priorVestedPct: 0,
    creditedServiceYears: 0,
    priorEmployerBalance: 0,
    priorAppliesToNewMoney: true,
    futureService: "qualifies",
  };
}

/** One authoritative component list; old offers become one match component at the boundary. */
export function retirementContributions(offer: Offer): RetirementContribution[] {
  return (
    offer.retirement.contributions ?? [
      {
        id: "legacy-match",
        name: "Employer match",
        kind: "match",
        basis: "salary",
        eligibleCompensation: null,
        eligibility: "eligible",
        condition: "",
        tiers: [...offer.retirement.match].sort((a, b) => a.upToPct - b.upToPct),
        vesting: offer.retirement.vesting,
        history: newHireHistory(),
        sourceTermIds: [],
      },
    ]
  );
}

export function contributionBasis(offer: Offer, c: RetirementContribution): number | null {
  const amount = c.basis === "salary" ? offer.salary : c.eligibleCompensation;
  return amount !== null && Number.isFinite(amount) && amount >= 0
    ? Math.min(amount, RETIREMENT_COMPENSATION_LIMIT)
    : null;
}

export function tierMatch(
  tiers: readonly { rate: number; upToPct: number }[],
  basis: number,
  employee: number,
): number {
  if (basis <= 0) return 0;
  let previous = 0;
  let dollars = 0;
  for (const t of [...tiers].sort((a, b) => a.upToPct - b.upToPct)) {
    dollars +=
      t.rate *
      Math.max(0, Math.min(employee, (basis * t.upToPct) / 100) - (basis * previous) / 100);
    previous = t.upToPct;
  }
  return dollars;
}

export function componentFunding(
  offer: Offer,
  c: RetirementContribution,
  employee: number,
): ComponentFunding {
  const issues: string[] = [];
  const result: ComponentFunding = {
    id: c.id,
    name: c.name,
    kind: c.kind,
    baseline: null,
    min: null,
    max: null,
    issues,
  };
  if (c.eligibility === "ineligible") return { ...result, baseline: 0, min: 0, max: 0 };
  if (c.eligibility !== "eligible") {
    issues.push(`${c.name}: confirm eligibility for the annual estimate.`);
    return result;
  }
  const basis = contributionBasis(offer, c);
  if (basis === null) {
    issues.push(`${c.name}: confirm eligible compensation.`);
    return result;
  }
  if (c.basis === "eligible" && c.eligibleCompensation! > offer.salary)
    issues.push(
      `${c.name}: eligible compensation includes pay beyond the modeled base salary; bonus cash flows remain outside this estimate.`,
    );
  if (c.kind === "fixed") {
    const threshold =
      c.threshold === "social_security"
        ? SS_WAGE_CAP
        : c.threshold === "amount"
          ? c.thresholdAmount
          : 0;
    if (threshold === null || !Number.isFinite(threshold) || threshold < 0) {
      issues.push(`${c.name}: confirm the additional-contribution threshold.`);
      return result;
    }
    const dollars =
      (basis * c.ratePct) / 100 +
      c.annualDollars +
      (c.threshold === "none" ? 0 : (Math.max(0, basis - threshold) * c.additionalRatePct) / 100);
    return { ...result, baseline: dollars, min: dollars, max: dollars };
  }
  if (c.kind === "match") {
    const dollars = tierMatch(c.tiers, basis, employee);
    return { ...result, baseline: dollars, min: dollars, max: dollars };
  }
  const factor = c.rangeUnit === "percent" ? basis / 100 : 1;
  return { ...result, baseline: 0, min: c.min * factor, max: c.max * factor };
}

/** No midpoint, invented eligibility, or arbitrary allocation of an over-limit award. */
export function retirementFunding(offer: Offer, employee: number): RetirementFunding {
  const invalid = retirementRuleIssues(retirementContributions(offer));
  if (invalid.length) throw new Error(invalid.join(" "));
  const components = retirementContributions(offer).map((c) =>
    componentFunding(offer, c, employee),
  );
  const fixed = components
    .filter((c) => c.kind === "fixed")
    .reduce((s, c) => s + (c.baseline ?? 0), 0);
  const match = components
    .filter((c) => c.kind === "match")
    .reduce((s, c) => s + (c.baseline ?? 0), 0);
  const variable = components.filter((c) => c.kind === "discretionary");
  const sumRange = (key: "min" | "max") =>
    variable.some((c) => c[key] === null) ? null : variable.reduce((s, c) => s + c[key]!, 0);
  const annualAdditionLimit = Math.min(
    RETIREMENT_ANNUAL_ADDITIONS_LIMIT,
    Math.max(0, offer.salary),
  );
  const issues = components.flatMap((c) => c.issues);
  const baseline = fixed + match;
  const exceedsLimit = employee + baseline > annualAdditionLimit + 0.001;
  let discretionaryMin = sumRange("min");
  let discretionaryMax = sumRange("max");
  if (exceedsLimit)
    issues.push(
      "Employee and baseline employer contributions exceed the regular annual additions limit. Confirm the plan's allocation rules.",
    );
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
      "The discretionary range reaches the annual additions limit. Its available range and allocation need confirmation.",
    );
  }
  const cents = (n: number) => Math.round((n + 1e-9) * 100) / 100;
  return {
    components: components.map((c) => ({
      ...c,
      baseline: c.baseline === null ? null : cents(c.baseline),
      min: c.min === null ? null : cents(c.min),
      max: c.max === null ? null : cents(c.max),
    })),
    fixed: cents(fixed),
    match: cents(match),
    baseline: cents(baseline),
    discretionaryMin: discretionaryMin === null ? null : cents(discretionaryMin),
    discretionaryMax: discretionaryMax === null ? null : cents(discretionaryMax),
    complete: !issues.length,
    issues,
    annualAdditionLimit,
    exceedsLimit,
  };
}

function requiredMatchDollars(offer: Offer): number {
  return Math.max(
    0,
    ...retirementContributions(offer)
      .filter((c) => c.kind === "match" && c.eligibility === "eligible")
      .map((c) => {
        const basis = contributionBasis(offer, c);
        return basis === null || c.kind !== "match"
          ? 0
          : (basis * Math.max(0, ...c.tiers.map((t) => t.upToPct))) / 100;
      }),
  );
}

export function maximumEmployeeDollars(offer: Offer): number {
  if (!offer.retirement.contributions) return Math.min(Math.max(0, offer.salary), LIMIT_401K);
  let lo = 0;
  let hi = Math.min(Math.max(0, offer.salary), LIMIT_401K);
  if (retirementFunding(offer, 0).exceedsLimit) return 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (retirementFunding(offer, mid).exceedsLimit) hi = mid;
    else lo = mid;
  }
  return Math.floor((lo + 1e-7) * 100) / 100;
}

export function solveRetirementTarget(offer: Offer, ready = true): RetirementTarget {
  const maximum = maximumEmployeeDollars(offer);
  const fullMatch = Math.min(requiredMatchDollars(offer), maximum);
  const target = offer.salary * TARGET_SAVINGS_RATE;
  let lo = fullMatch;
  let hi = maximum;
  if (ready)
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (mid + retirementFunding(offer, mid).baseline + 0.000001 >= target) hi = mid;
      else lo = mid;
    }
  const dollars = ready ? hi : fullMatch;
  const step = offer.retirement.contributionStepPct ?? 0.01;
  if (!Number.isFinite(step) || step <= 0 || step > 100)
    throw new Error("Confirm a valid payroll contribution increment.");
  const maxPct = offer.salary > 0 ? (maximum / offer.salary) * 100 : 0;
  const rawPct = offer.salary > 0 ? (dollars / offer.salary) * 100 : 0;
  let pct = Math.ceil((rawPct - 1e-8) / step) * step;
  if (pct > maxPct + 1e-8) pct = Math.floor((maxPct + 1e-8) / step) * step;
  pct = Math.max(0, Number(pct.toFixed(8)));
  const employeeDollars = employee401kDollars(offer, pct);
  const baselineEmployer = retirementFunding(offer, employeeDollars).baseline;
  const totalSavings = employeeDollars + baselineEmployer;
  const gap = Math.max(0, Math.round((target - totalSavings) * 100) / 100);
  return {
    employeePct: pct,
    fullMatchEmployeePct: offer.salary > 0 ? (fullMatch / offer.salary) * 100 : 0,
    employeeDollars,
    baselineEmployer,
    totalSavings,
    targetDollars: target,
    gap,
    met: gap <= 0.01,
    limited: ready && gap > 0.01,
    fullMatchGap: Math.max(
      0,
      Math.round(
        (fullMatchDollars(offer) - retirementFunding(offer, employeeDollars).match) * 100,
      ) / 100,
    ),
  };
}

/** Plot all baseline employer funding, stopping employee dollars at applicable limits. */
export function retirementFundingCurve(offer: Offer, percentages: number[]) {
  const maximum = maximumEmployeeDollars(offer);
  const maxPct = offer.salary > 0 ? (maximum / offer.salary) * 100 : 0;
  const edges = retirementContributions(offer).flatMap((c) =>
    c.kind === "match"
      ? c.tiers.map((t) =>
          offer.salary > 0 ? ((contributionBasis(offer, c) ?? 0) * t.upToPct) / offer.salary : 0,
        )
      : [],
  );
  const pcts = [...new Set([0, maxPct, ...percentages, ...edges])]
    .filter((p) => Number.isFinite(p) && p >= 0)
    .sort((a, b) => a - b);
  return pcts.map((pct) => ({
    pct,
    funding: retirementFunding(offer, Math.min(maximum, (offer.salary * pct) / 100)),
  }));
}

/** Reject malformed monetary rules even when a caller bypasses the editor. Unknown facts stay null. */
export function retirementRuleIssues(components: RetirementContribution[]): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  const valid = (n: number) => Number.isFinite(n) && n >= 0;
  for (const c of components) {
    if (!c.id || ids.has(c.id)) issues.push("Contribution IDs must be unique and nonempty.");
    ids.add(c.id);
    if (!c.name.trim()) issues.push("Name each employer contribution.");
    if (c.eligibleCompensation !== null && !valid(c.eligibleCompensation))
      issues.push(`${c.name}: eligible compensation must be nonnegative.`);
    if (
      c.kind === "fixed" &&
      (![c.ratePct, c.annualDollars, c.additionalRatePct].every(valid) ||
        c.ratePct > 100 ||
        c.additionalRatePct > 100 ||
        (c.thresholdAmount !== null && !valid(c.thresholdAmount)))
    )
      issues.push(`${c.name}: check the fixed contribution amounts.`);
    if (
      c.kind === "discretionary" &&
      (![c.min, c.max].every(valid) || c.max < c.min || (c.rangeUnit === "percent" && c.max > 100))
    )
      issues.push(`${c.name}: check the discretionary minimum and maximum.`);
    if (c.kind === "match") {
      let prev = 0;
      for (const t of c.tiers) {
        if (
          !valid(t.rate) ||
          t.rate > 5 ||
          !valid(t.upToPct) ||
          t.upToPct <= prev ||
          t.upToPct > 100
        )
          issues.push(`${c.name}: match tiers must have increasing upper limits and valid rates.`);
        prev = t.upToPct;
      }
    }
    const v = c.vesting;
    if (v?.type === "cliff" && (!Number.isInteger(v.years) || v.years < 1 || v.years > 10))
      issues.push(`${c.name}: check the vesting cliff.`);
    if (v?.type === "graded") {
      let year = -1,
        pct = 0;
      for (const s of v.schedule) {
        if (
          !Number.isInteger(s.year) ||
          s.year <= year ||
          s.year > 10 ||
          !valid(s.pct) ||
          s.pct < pct ||
          s.pct > 100
        )
          issues.push(`${c.name}: check the vesting schedule.`);
        year = s.year;
        pct = s.pct;
      }
      if (!v.schedule.length || pct !== 100)
        issues.push(`${c.name}: vesting must eventually reach 100%.`);
    }
    const h = c.history;
    if (
      (h.priorVestedPct !== null && (!valid(h.priorVestedPct) || h.priorVestedPct > 100)) ||
      (h.creditedServiceYears !== null && !valid(h.creditedServiceYears)) ||
      (h.priorEmployerBalance !== null && !valid(h.priorEmployerBalance))
    )
      issues.push(`${c.name}: check prior service, vested percentage, and balance.`);
  }
  return [...new Set(issues)];
}
