import { formatMoney } from "@/components/stub";
import { bonusAmount, defaultCallouts } from "@/lib/engine";
import { useDecoder } from "@/state/DecoderContext";
import type { StubView } from "@/state/decoderState";
export function RewardsSummary({ view }: { view: StubView }) {
  const { state, dispatch } = useDecoder();
  const o = view.offer;
  if (!o || (!o.defaults && !o.bonuses?.length)) return null;
  const notes = defaultCallouts(o),
    calc = view.calc;
  return (
    <div className="mt-6 space-y-4" data-testid="bonus-default-details">
      {o.bonuses?.length ? (
        <section aria-label="Bonus choices" className="space-y-3 border-t border-ink pt-3">
          <h3 className="m-0 text-base font-semibold">Bonuses, shown separately</h3>
          <p className="m-0 text-sm">
            {state.includeSigning
              ? "This annualized package illustration adds selected joining payments once."
              : "Normal annual comparison: joining payments are shown below and excluded from these totals."}{" "}
            Regular monthly spending money uses salary alone.
          </p>
          {o.bonuses.map((b) => (
            <div key={b.id} className="text-sm">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={b.included}
                  onChange={(e) =>
                    dispatch({
                      type: "setBonusIncluded",
                      slot: view.slot,
                      id: b.id,
                      value: e.target.checked,
                    })
                  }
                />
                <span>
                  <strong>{b.name}</strong>
                  {b.award ? ` · award ${b.award}` : ""}: {formatMoney(bonusAmount(o, b))}
                  {b.kind === "signing" ? " once" : " per annual award"} ·{" "}
                  {b.certainty === "at_risk"
                    ? "AT RISK"
                    : b.certainty === "unknown"
                      ? "guarantee not confirmed"
                      : "guaranteed subject to stated terms"}
                  .{" "}
                  {b.eligibility === "unknown"
                    ? "Eligibility needs confirmation; value is excluded."
                    : b.eligibility === "ineligible"
                      ? "Not eligible; excluded."
                      : ""}
                </span>
              </label>
              <p className="m-0 mt-1 pl-5">
                Payment: {b.paymentTiming || "not confirmed"}.
                {b.condition ? ` Conditions: ${b.condition}` : ""}
                {b.repayment ? ` Repayment / clawback: ${b.repayment}` : ""}
              </p>
              {o.defaults?.retirementEnrollment === "automatic" &&
              b.defaultTiming === "before_enrollment" ? (
                <p className="m-0 mt-1 pl-5 text-correction">
                  Paid before automatic enrollment: default bonus 401(k) contribution is 0%. Confirm
                  bonus matching and true-up rules before treating any match as permanently lost.
                </p>
              ) : null}
            </div>
          ))}
          {calc?.bonuses ? (
            <p className="m-0 text-sm">
              Selected bonus cash in this illustration: {formatMoney(calc.bonuses.gross)} gross;
              incremental annual take-home {formatMoney(calc.bonuses.incrementalNetPay)} after
              modeled taxes and contributions. Bonus 401(k):{" "}
              {formatMoney(calc.bonuses.employee401k)}. These amounts are separate payments, not
              regular monthly salary.
              {calc.bonuses.atRiskIncluded ? " This comparison includes at-risk compensation." : ""}
            </p>
          ) : null}
        </section>
      ) : null}
      {notes.length ? (
        <section
          aria-label="No-action election callouts"
          className="border-l-2 border-correction pl-3"
        >
          <h3 className="m-0 text-base font-semibold">If you make no elections</h3>
          <ul className="mb-0 mt-2 space-y-2 pl-4 text-sm">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
