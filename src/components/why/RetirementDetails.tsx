import { formatMoney } from "@/components/stub";
import {
  projectCalcVesting,
  retirementFundingCurve,
  type CalcResult,
  type Offer,
  type OfferResult,
} from "@/lib/engine";

import { retirementRange } from "./retirementFormat";
import { useElementWidth } from "./useElementWidth";
import { niceTicks, tickMoney, yAxisLeft } from "./chartKit";
function FundingChart({ offer, result }: { offer: Offer; result: OfferResult }) {
  const [ref, width] = useElementWidth<HTMLDivElement>(500);
  const W = Math.max(280, width);
  const salaryDefault = result.default.regularPay ?? result.default,
    salaryRecommended = result.recommended.regularPay ?? result.recommended;
  const points = retirementFundingCurve(offer, [
    result.default.employeePct,
    result.recommended.employeePct,
  ]);
  const xMax = Math.max(1, ...points.map((p) => p.pct));
  const yMax = Math.max(
    1000,
    ...points.map((p) => p.funding.baseline + (p.funding.discretionaryMax ?? 0)),
  );
  const ticks = niceTicks(0, yMax, 4);
  const top = ticks[ticks.length - 1] ?? yMax;
  const left = yAxisLeft(ticks.map(tickMoney));
  const x = (p: number) => left + (p / xMax) * (W - left - 12);
  const y = (n: number) => 200 - (n / top) * 170;
  const lower = points.map(
    (p) => `${x(p.pct)},${y(p.funding.baseline + (p.funding.discretionaryMin ?? 0))}`,
  );
  const upper = [...points]
    .reverse()
    .map((p) => `${x(p.pct)},${y(p.funding.baseline + (p.funding.discretionaryMax ?? 0))}`);
  const hasRange =
    points.every((p) => p.funding.discretionaryMax !== null) &&
    points.some((p) => (p.funding.discretionaryMax ?? 0) > 0);
  return (
    <div ref={ref} className="mt-4">
      <svg
        role="img"
        aria-label="Annual employer retirement funding against employee contribution percentage. Solid line: fixed plus earned match. Shaded band: discretionary range."
        viewBox={`0 0 ${W} 246`}
        className="block w-full"
        fontSize="13"
      >
        {ticks.map((n) => (
          <g key={n}>
            <line
              x1={left}
              x2={W - 12}
              y1={y(n)}
              y2={y(n)}
              stroke="var(--ink-soft)"
              strokeDasharray="2 4"
            />
            <text x={left - 8} y={y(n) + 4} textAnchor="end" fill="var(--ink)">
              {tickMoney(n)}
            </text>
          </g>
        ))}
        {hasRange ? (
          <polygon
            points={[...lower, ...upper].join(" ")}
            fill="var(--carbon)"
            fillOpacity="0.15"
          />
        ) : null}
        <polyline
          points={points.map((p) => `${x(p.pct)},${y(p.funding.baseline)}`).join(" ")}
          stroke="var(--ink)"
          strokeWidth="2"
          fill="none"
        />
        {[
          { label: "Default", calc: salaryDefault, color: "var(--ink)" },
          { label: "Suggested", calc: salaryRecommended, color: "var(--carbon)" },
        ].map((m) => (
          <circle
            key={m.label}
            cx={x(m.calc.employeePct)}
            cy={y(m.calc.retirementFunding?.baseline ?? m.calc.employerMatch)}
            r="4"
            fill={m.color}
          >
            <title>
              {m.label} {m.calc.employeePct}%:{" "}
              {formatMoney(m.calc.retirementFunding?.baseline ?? m.calc.employerMatch)} baseline
            </title>
          </circle>
        ))}
        {[0, xMax / 2, xMax].map((p) => (
          <text
            key={p}
            x={x(p)}
            y="218"
            textAnchor={p === xMax ? "end" : p === 0 ? "start" : "middle"}
            fill="var(--ink)"
          >
            {Number(p.toFixed(2))}%
          </text>
        ))}
        <text x={W - 12} y="242" textAnchor="end" fill="var(--ink)">
          Your contribution, % of salary
        </text>
      </svg>
      <p className="m-0 text-xs text-ink-soft">
        Solid: salary-based fixed + earned match; bonus funding is listed separately.{" "}
        {hasRange ? "Shaded: possible discretionary funding. " : ""}
        Dots: defaults {result.default.employeePct}%, suggested {result.recommended.employeePct}%.{" "}
        Employee dollars stop at applicable limits. Unknown components are omitted from the line.
      </p>
    </div>
  );
}

export function RetirementDetails({
  offer,
  result,
  calc,
}: {
  offer: Offer;
  result: OfferResult;
  calc: CalcResult;
}) {
  const funding = calc.retirementFunding!,
    target = result.retirementTarget!;
  const projection = projectCalcVesting(offer, calc);
  return (
    <div className="space-y-4" data-testid="retirement-details">
      <p className="m-0">
        At the selected {calc.employeePct}%, baseline employer funding is{" "}
        <strong>{formatMoney(funding.baseline)} a year</strong>
        {!funding.complete ? " from confirmed components only" : ""}.
      </p>
      <dl className="m-0 space-y-2 text-sm">
        {funding.components.map((c) => (
          <div key={c.id}>
            <dt className="font-semibold">
              {c.name} ({c.kind})
            </dt>
            <dd className="m-0">
              {retirementRange(c.min, c.max)} per year
              {c.kind === "discretionary" ? "; at risk, excluded from baseline and target" : ""}
            </dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-sm">
        Employer defaults: {formatMoney(result.default.retirementFunding!.baseline)} baseline at{" "}
        {result.default.employeePct}%. Suggested:{" "}
        {formatMoney(result.recommended.retirementFunding!.baseline)} at{" "}
        {result.recommended.employeePct}%.
      </p>
      <p className="m-0 text-sm">
        The suggested {target.employeePct}% employee contribution plus{" "}
        {formatMoney(target.baselineEmployer)} of baseline employer funding puts{" "}
        {formatMoney(target.totalSavings)} toward the {formatMoney(target.targetDollars)} annual 15%
        target.{" "}
        {target.gap > 0
          ? `${formatMoney(target.gap)} remains to reach the target${target.limited ? " under the contribution limits and payroll increment" : " while debt and the cash buffer take priority"}. `
          : ""}
        {target.fullMatchGap > 0
          ? `${formatMoney(target.fullMatchGap)} of the stated full match is unreachable at the suggested contribution. `
          : ""}
        HSA savings are additional.
      </p>
      <FundingChart offer={offer} result={result} />
      <h5 className="m-0 text-sm font-semibold">If you leave after 1, 2, or 3 years</h5>
      <p className="m-0 text-xs text-ink-soft">
        Annual scenario: constant salary and contribution rate, repeated annual funding, current
        limits, no investment growth. Future years follow each contribution&apos;s confirmed service
        assumption. Timing and partial years are not modeled. Your own contributions are always
        vested.
      </p>
      <div className="space-y-3">
        {projection.rows.map((row) => (
          <details key={row.year} className="border-t border-ink-soft pt-3">
            <summary className="cursor-pointer text-sm">
              <strong>
                After {row.year} {row.year === 1 ? "year" : "years"}
              </strong>
              : new employer money at risk {retirementRange(row.atRiskMin, row.atRiskMax)}
            </summary>
            <p className="text-sm">
              Accumulated new employer funding: {retirementRange(row.fundedMin, row.fundedMax)}. You
              keep: {retirementRange(row.keptMin, row.keptMax)}.
            </p>
            <ul className="space-y-2 pl-5 text-sm">
              {row.components.map((c) => (
                <li key={c.id}>
                  {c.name}: {c.vestedPct === null ? "vesting unknown" : `${c.vestedPct}% vested`};
                  new money at risk {retirementRange(c.atRiskMin, c.atRiskMax)}. Prior employer
                  balance at risk:{" "}
                  {c.priorAtRisk === null
                    ? "unknown / balance not supplied"
                    : formatMoney(c.priorAtRisk)}
                  .
                </li>
              ))}
            </ul>
            <p className="text-xs">
              Prior employer balance at risk, separate from new funding:{" "}
              {row.priorAtRisk === null
                ? "unknown / balance not supplied"
                : formatMoney(row.priorAtRisk)}
              .
            </p>
          </details>
        ))}
      </div>
      {projection.issues.length ? (
        <ul className="space-y-1 pl-5 text-sm text-correction">
          {projection.issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
