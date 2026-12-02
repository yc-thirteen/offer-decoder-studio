import { useEffect, useId, useState } from "react";
import { LineItem, formatMoney } from "@/components/stub";
import { retirementTaxRate, rothComparison } from "@/lib/engine";
import { useDecoder } from "@/state/DecoderContext";
import { memoName } from "@/components/decoder/memoText";
import { formatRate } from "@/components/method/methodContent";

export function RothComparisonPanel() {
  const { state, view, dispatch } = useDecoder();
  const rate = retirementTaxRate(state.profile);
  const [draft, setDraft] = useState(String(Number((rate * 100).toFixed(2))));
  const [invalid, setInvalid] = useState(false);
  const id = useId();
  useEffect(() => {
    setDraft((text) =>
      text.trim() && Number(text) === rate * 100 ? text : String(Number((rate * 100).toFixed(2))),
    );
    setInvalid(false);
  }, [rate]);
  const ready = view.stubs.filter((s) => s.offer && s.calc && !s.calc.cashPayUnknown);

  return (
    <article aria-labelledby="why-roth" className="border border-ink bg-stub p-4 md:p-6">
      <h3 id="why-roth" className="m-0 mb-3">
        Roth vs. traditional
      </h3>
      <p className="m-0 mb-4 max-w-prose">
        Traditional saves income tax today; qualified Roth withdrawals are tax-free. Compare the tax
        saved now with your assumed combined tax rate on retirement withdrawals.
      </p>
      <label htmlFor={id} className="block text-sm">
        Assumed combined tax rate in retirement
      </label>
      <div className="mt-1 flex h-10 w-28 items-center border border-ink">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={draft}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-note${invalid ? ` ${id}-error` : ""}`}
          className="amount h-full w-full min-w-0 bg-transparent px-2"
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const n = /^\d+(\.\d*)?$|^\.\d+$/.test(text.trim()) ? Number(text) : NaN;
            const valid = Number.isFinite(n) && n >= 0 && n <= 100;
            setInvalid(!valid);
            if (valid) dispatch({ type: "setProfile", patch: { retirementTaxRate: n / 100 } });
          }}
        />
        <span aria-hidden="true" className="pr-2">
          %
        </span>
      </div>
      <p id={`${id}-note`} className="m-0 mt-1 mb-4 max-w-prose text-sm text-ink-soft">
        Federal, state and local income tax together. This assumption also adjusts traditional
        employee and employer retirement savings in every bottom line. It starts at 15%.
      </p>
      {invalid ? (
        <p id={`${id}-error`} className="text-sm text-correction" role="alert">
          Enter a rate from 0 to 100%. Figures still use the last valid rate.
        </p>
      ) : null}
      {ready.length === 0 ? (
        <p>Confirm an offer and its payroll elections to compare tax treatments.</p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-2">
          {ready.map((stub) => {
            const offer = stub.offer!;
            const current = stub.calc!;
            const example = current.employee401k > 0 ? current : stub.result!.recommended;
            const c = rothComparison(offer, state.profile, example);
            return (
              <section
                key={stub.slot}
                className="min-w-0"
                aria-labelledby={`roth-offer-${stub.slot}`}
              >
                <h4 id={`roth-offer-${stub.slot}`} className="m-0 mb-2 font-semibold">
                  {memoName(offer.employer, stub.slot)} (offer {stub.slot + 1})
                </h4>
                {!offer.retirement.rothAvailable ? (
                  <p>
                    This employer does not offer a Roth 401(k). The suggested plan uses traditional
                    contributions.
                  </p>
                ) : c.breakEvenRate === null ? (
                  <p>Set a positive 401(k) contribution in My plan to see a break-even rate.</p>
                ) : (
                  <>
                    {current.employee401k === 0 ? (
                      <p className="text-sm">
                        Your current contribution is $0; this illustration uses the suggested
                        contribution.
                      </p>
                    ) : null}
                    <dl className="m-0">
                      <LineItem
                        label="Employee contribution compared"
                        amount={formatMoney(c.contribution)}
                      />
                      <LineItem
                        label="Current tax saved with traditional"
                        amount={formatMoney(c.taxSavings.total)}
                      />
                      <LineItem
                        label="Break-even future combined tax rate"
                        amount={formatRate(c.breakEvenRate)}
                        rule="light"
                      />
                    </dl>
                    <p className="text-sm">
                      A future rate below {formatRate(c.breakEvenRate)} favors traditional; a higher
                      rate favors Roth under the illustration below. At your{" "}
                      {formatRate(c.futureRate)} assumption,{" "}
                      {c.tied
                        ? "the two are approximately even"
                        : `${c.suggested === "roth" ? "Roth" : "traditional"} comes out ahead`}
                      . Choose either available account type in My plan.
                    </p>
                    {c.rothAtSameCost !== null ? (
                      <details>
                        <summary className="cursor-pointer text-sm font-semibold">
                          Compare at the same take-home cost
                        </summary>
                        <p className="text-sm">
                          A {formatMoney(c.contribution)} traditional contribution costs{" "}
                          {formatMoney(c.currentCost)} of take-home pay. The same cash cost funds{" "}
                          {formatMoney(c.rothAtSameCost)} in Roth. Before growth, traditional leaves{" "}
                          {formatMoney(c.traditionalAfterTax)} after the assumed withdrawal tax;
                          Roth leaves {formatMoney(c.rothAtSameCost)}.
                        </p>
                        <p className="text-sm text-ink-soft">
                          Employee-only tax illustration with equal investment growth and qualified
                          withdrawals. Employer funding is excluded. Reducing contributions can
                          reduce your match: claim the full match before applying a smaller Roth
                          amount. Contribution limits and tax on investments outside the plan can
                          change the comparison.
                        </p>
                      </details>
                    ) : (
                      <p className="text-sm text-ink-soft">
                        A modeled tax threshold makes the equal-cash-cost illustration unavailable.
                        Compare the actual take-home figures for each account type in My plan.
                      </p>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
      <p className="m-0 mt-5 max-w-prose text-sm text-ink-soft">
        Early in your career, strong expected income growth can be a reason to consider Roth. Age
        alone does not establish your future tax rate. Local tax savings use your manual rate and
        selected income base; an unentered local tax is excluded.
      </p>
    </article>
  );
}
