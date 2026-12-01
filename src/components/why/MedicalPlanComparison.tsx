import {
  cheapestPlansAt,
  healthComparison,
  medicalScenarioCosts,
  type HealthPlan,
} from "@/lib/engine";
import { formatMoney } from "@/components/stub";
import type { PlanLine } from "./healthChart";

/** Labels only: interval boundaries and all winning sets are computed by the engine. */
export function MedicalPlanComparison({
  plans,
  lines,
  spend,
}: {
  plans: HealthPlan[];
  lines: PlanLine[];
  spend: number;
}) {
  const comparison = healthComparison(plans);
  const current = new Set(cheapestPlansAt(plans, spend).planIds);
  const names = (ids: string[]) => ids.map((id) => plans.find((p) => p.id === id)!.name).join(", ");
  const boundary = (n: number) => formatMoney(n, { cents: Math.abs(n - Math.round(n)) > 1e-6 });
  return (
    <div className="mt-5 text-sm" data-medical-comparison="">
      <table className="w-full table-fixed border-collapse" data-medical-costs="">
        <caption className="mb-2 text-left font-semibold">
          All plans at {formatMoney(spend)} of spending
        </caption>
        <thead>
          <tr className="border-b border-ink">
            <th scope="col" className="w-[58%] py-2 pr-3 text-left">
              Plan
            </th>
            <th scope="col" className="py-2 text-right">
              Yearly cost
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr
              key={line.plan.id}
              className="border-b border-ink/25"
              data-medical-plan-row={line.plan.id}
            >
              <th
                scope="row"
                className="py-3 pr-3 text-left align-top font-normal [overflow-wrap:anywhere]"
              >
                {line.plan.name}
                {current.has(line.plan.id) ? (
                  <span className="mt-1 block font-semibold text-carbon">
                    {current.size > 1 ? "Tied for lowest cost" : "Lowest cost here"}
                  </span>
                ) : null}
                {line.kind === "recommended" ? (
                  <span className="mt-1 block text-ink-soft">Suggested for your settings</span>
                ) : null}
              </th>
              <td className="amount py-3 text-right align-top">
                {formatMoney(line.costAtSpend, { cents: true })}
                <span className="mt-1 block text-xs text-ink-soft">
                  Modeled max
                  <br />
                  {formatMoney(line.worstCase, { cents: true })}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h5 className="mb-2 mt-5 text-sm font-semibold">Lowest cost across spending levels</h5>
      <ul className="m-0 space-y-2 pl-5" data-medical-ranges="">
        {comparison.ranges.map((range, i) => (
          <li key={i}>
            {range.from === 0 && range.to === null
              ? "At every spending level"
              : range.from === 0
                ? `Below about ${boundary(range.to!)}`
                : range.to === null
                  ? `Above about ${boundary(range.from)}`
                  : `Between about ${boundary(range.from)} and ${boundary(range.to)}`}
            : {names(range.planIds)}
            {range.planIds.length > 1 ? " (tied)" : ""}.
          </li>
        ))}
        {comparison.ties.map((tie, i) => (
          <li key={`tie-${i}`}>
            {names(tie.planIds)} tie for lowest cost at about {boundary(tie.spend)}.
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-soft">
        Ranges use unrounded costs. Displayed boundaries are approximate; plans can tie at a
        boundary.
      </p>
      <h5 className="mb-2 mt-5 text-sm font-semibold">Three spending scenarios</h5>
      <dl className="m-0 space-y-3" data-medical-scenarios="">
        {medicalScenarioCosts(plans).map((scenario) => (
          <div key={scenario.id}>
            <dt className="font-semibold">
              {scenario.label} ({formatMoney(scenario.spend)} in bills)
            </dt>
            <dd className="m-0 [overflow-wrap:anywhere]">
              {names(scenario.planIds)}: {formatMoney(scenario.cost!, { cents: true })}
              {scenario.planIds.length > 1 ? " each (tied)" : ""}.
            </dd>
          </div>
        ))}
      </dl>
      <p className="mb-0 mt-3 text-xs text-ink-soft">
        These show the lowest modeled costs. Without an emergency fund, the suggested plan instead
        minimizes the modeled worst case.
      </p>
    </div>
  );
}
