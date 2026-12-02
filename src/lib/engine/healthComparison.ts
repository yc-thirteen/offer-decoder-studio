/** Exact lower envelope of the existing piecewise-linear, active-election plan costs. */
import { breakpoints, planCost } from "./health";
import type { HealthPlan } from "./types";

const EPS = 1e-7;
export const MEDICAL_SCENARIOS = [
  { id: "healthy", label: "Healthy year", spend: 500 },
  { id: "visits", label: "A few visits", spend: 2000 },
  { id: "bad", label: "Bad year", spend: 20000 },
] as const;

export interface CheapestRange {
  from: number;
  /** null means the final interval continues without an upper spending limit. */
  to: number | null;
  /** All co-cheapest plans on the open interval; boundary ties are returned separately. */
  planIds: string[];
}
export interface HealthComparison {
  ranges: CheapestRange[];
  /** Isolated lowest-cost ties, including switches and touches at a curve's bend. */
  ties: { spend: number; planIds: string[] }[];
}

export function cheapestPlansAt(
  plans: readonly HealthPlan[],
  spend: number,
): { cost: number | null; planIds: string[] } {
  if (!plans.length) return { cost: null, planIds: [] };
  const costs = plans.map((p) => planCost(p, spend));
  const cost = Math.min(...costs);
  return {
    cost,
    planIds: plans.filter((_, i) => Math.abs(costs[i]! - cost) <= EPS).map((p) => p.id),
  };
}

const same = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
  !!a && !!b && a.length === b.length && a.every((id, i) => id === b[i]);

export function healthComparison(plans: readonly HealthPlan[]): HealthComparison {
  if (!plans.length) return { ranges: [], ties: [] };
  // Includes a point after the last bend: every curve is constant from there onward.
  const knots = breakpoints(plans);
  const cuts = [...knots];
  for (let k = 1; k < knots.length; k++) {
    const lo = knots[k - 1]!,
      hi = knots[k]!;
    for (let i = 0; i < plans.length; i++)
      for (let j = i + 1; j < plans.length; j++) {
        const left = planCost(plans[i]!, lo) - planCost(plans[j]!, lo);
        const right = planCost(plans[i]!, hi) - planCost(plans[j]!, hi);
        // Equal segments need no sampled roots: their endpoints already partition the domain.
        if ((left < 0 && right > 0) || (left > 0 && right < 0))
          cuts.push(lo + (hi - lo) * (-left / (right - left)));
      }
  }
  const sorted = [...new Set(cuts)]
    .sort((a, b) => a - b)
    .filter(
      (cut, i, all) =>
        i === 0 || cut - all[i - 1]! > Math.max(1e-7, Number.EPSILON * 16 * Math.abs(cut)),
    );
  const cells: CheapestRange[] = sorted.map((from, i) => ({
    from,
    to: sorted[i + 1] ?? null,
    planIds: cheapestPlansAt(
      plans,
      i + 1 < sorted.length ? from + (sorted[i + 1]! - from) / 2 : from,
    ).planIds,
  }));
  const ranges: CheapestRange[] = [];
  for (const cell of cells) {
    const previous = ranges[ranges.length - 1];
    if (previous && same(previous.planIds, cell.planIds)) previous.to = cell.to;
    else ranges.push({ ...cell });
  }
  const ties = sorted.flatMap((spend, i) => {
    const planIds = cheapestPlansAt(plans, spend).planIds;
    // A tied interval already conveys its shared winners; retain extra point-only ties.
    return planIds.length > 1 &&
      !same(planIds, cells[i - 1]?.planIds) &&
      !same(planIds, cells[i]?.planIds)
      ? [{ spend, planIds }]
      : [];
  });
  return { ranges, ties };
}

export function medicalScenarioCosts(plans: readonly HealthPlan[]) {
  return MEDICAL_SCENARIOS.map((scenario) => ({
    ...scenario,
    ...cheapestPlansAt(plans, scenario.spend),
  }));
}
