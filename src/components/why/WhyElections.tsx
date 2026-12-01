/**
 * "Why these elections" (harness/DESIGN.md): panels on --stub that each open with the
 * conclusion, then the chart that shows it.
 */
import { HealthCostsPanel } from "./HealthCostsPanel";
import { LifeInsurancePanel } from "./LifeInsurancePanel";
import { MatchVestingPanel } from "./MatchVestingPanel";
import { TaxPanel } from "./TaxPanel";
import { RothComparisonPanel } from "./RothComparisonPanel";

export function WhyElections() {
  return (
    <section aria-labelledby="why-heading" className="border-t border-ink pt-6 pb-12">
      <h2 id="why-heading" className="m-0 mb-4">
        Why these elections
      </h2>
      <p className="mb-4 text-sm text-ink-soft">
        Health and match charts compare the employer defaults with the suggested plan. The tax panel
        follows your selected contribution settings.
      </p>
      <div className="flex flex-col gap-6">
        <HealthCostsPanel />
        <MatchVestingPanel />
        <LifeInsurancePanel />
        <TaxPanel />
        <RothComparisonPanel />
      </div>
    </section>
  );
}
