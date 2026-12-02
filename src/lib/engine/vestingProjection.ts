/** Accumulated employer funding, with separate histories for each contribution. */
import { retirementContributions, retirementFunding, vestedPct } from "./retirement";
import type {
  Offer,
  RetirementContribution,
  VestingProjection,
  VestingProjectionRow,
  RetirementFunding,
  CalcResult,
} from "./types";

const cents = (n: number) => Math.round((n + 1e-9) * 100) / 100;

function projectionPct(c: RetirementContribution, years: number, prior: boolean): number | null {
  const v = c.vesting,
    h = c.history;
  if (v?.type === "immediate") return 100;
  if (!v || h.mode === "unknown") return null;
  const added =
    h.futureService === "qualifies" ? years : h.futureService === "does_not_qualify" ? 0 : null;
  if (h.mode === "new") return added === null ? null : vestedPct(v, added);
  if (h.priorVestedPct === 100 && (prior || h.priorAppliesToNewMoney === true)) return 100;
  if (!prior && h.priorAppliesToNewMoney === false)
    return added === null ? null : vestedPct(v, added);
  if (
    h.priorVestedPct === null ||
    h.creditedServiceYears === null ||
    added === null ||
    (!prior && h.priorAppliesToNewMoney === null)
  )
    return null;
  return Math.max(h.priorVestedPct, vestedPct(v, h.creditedServiceYears + added));
}

export function projectVesting(
  offer: Offer,
  employeeDollars: number,
  ledger?: { annual: RetirementFunding; once: RetirementFunding },
): VestingProjection {
  const funding = ledger?.annual ?? retirementFunding(offer, employeeDollars);
  const contributions = retirementContributions(offer);
  const issues = [...funding.issues, ...(ledger?.once.issues ?? [])];
  const rows = [1, 2, 3].map((year) => {
    const components = contributions.map((c, i) => {
      const f = funding.components[i]!;
      const pct = projectionPct(c, year, false);
      const priorPct = projectionPct(c, year, true);
      const rangeUnallocated = c.kind === "discretionary" && funding.discretionaryMax === null;
      const min = rangeUnallocated ? null : f.min;
      const max = rangeUnallocated ? null : f.max;
      const once = ledger?.once.components[i];
      const fundedMin =
        min === null || once?.min === null ? null : cents(min * year + (once?.min ?? 0));
      const fundedMax =
        max === null || once?.max === null ? null : cents(max * year + (once?.max ?? 0));
      const amount = (n: number | null, rate: number | null) =>
        n === 0 ? 0 : n === null || rate === null ? null : cents((n * rate) / 100);
      if (pct === null && f.max !== 0)
        issues.push(`${c.name}: confirm vesting, prior service, and whether future years qualify.`);
      if (c.history.mode !== "new" && c.history.priorEmployerBalance === null)
        issues.push(
          `${c.name}: prior employer-funded balance was not provided; new funding is shown separately.`,
        );
      return {
        id: c.id,
        name: c.name,
        kind: c.kind,
        vestedPct: pct,
        fundedMin,
        fundedMax,
        keptMin: amount(fundedMin, pct),
        keptMax: amount(fundedMax, pct),
        atRiskMin: amount(fundedMin, pct === null ? null : 100 - pct),
        atRiskMax: amount(fundedMax, pct === null ? null : 100 - pct),
        priorAtRisk: amount(
          c.history.priorEmployerBalance,
          priorPct === null ? null : 100 - priorPct,
        ),
      };
    });
    const sum = (
      key:
        | "fundedMin"
        | "fundedMax"
        | "keptMin"
        | "keptMax"
        | "atRiskMin"
        | "atRiskMax"
        | "priorAtRisk",
    ) =>
      components.some((c) => c[key] === null)
        ? null
        : cents(components.reduce((s, c) => s + c[key]!, 0));
    return {
      year,
      components,
      fundedMin: sum("fundedMin"),
      fundedMax: sum("fundedMax"),
      keptMin: sum("keptMin"),
      keptMax: sum("keptMax"),
      atRiskMin: sum("atRiskMin"),
      atRiskMax: sum("atRiskMax"),
      priorAtRisk: sum("priorAtRisk"),
    } satisfies VestingProjectionRow;
  });
  return { rows, issues: [...new Set(issues)] };
}

export function projectCalcVesting(offer: Offer, calc: CalcResult): VestingProjection {
  return projectVesting(
    offer,
    calc.bonuses?.regularEmployee401k ?? calc.employee401k,
    calc.bonuses
      ? { annual: calc.bonuses.annualFunding, once: calc.bonuses.oneTimeFunding }
      : undefined,
  );
}
