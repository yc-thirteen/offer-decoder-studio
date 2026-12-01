/**
 * The two pay stubs, bound to engine output (harness/DESIGN.md "Stub line items").
 * Every amount is the engine's number divided by the view's divisor (1 annual, pay periods
 * per paycheck); nothing here does finance. With a suggested or custom plan selected, each
 * amount that changes is struck and the recommended amount written beside it in carbon.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Amount, LineItem, Perforation, Stamp, StubShell } from "@/components/stub";
import {
  fullMatchDollars,
  LOCAL_TAX_BASES,
  RETIREMENT_TAX_RATE,
  type CalcResult,
  type CoverageTier,
  type Offer,
  type OfferResult,
} from "@/lib/engine";
import type { StubView } from "@/state/decoderState";
import { useDecoder } from "@/state/DecoderContext";
import {
  accountLabel,
  federalNote,
  limitNote,
  placeText,
  stateTaxNote,
  stateTaxRowLabel,
  vestingNote,
} from "./stubFormat";
import { RewardsSummary } from "./RewardsSummary";
import { WAIVED_PLAN_ID, UNKNOWN_PLAN_ID } from "@/lib/engine";
import { LetterReader } from "./LetterReader";
import { draftFromLetter, type LetterReview } from "./letterDraft";
import { OfferEditor } from "./OfferEditor";
import { blankDraft, draftFromOffer } from "./offerDraft";
import { ExtractionReview } from "./ExtractionReview";
import type { ExtractionReview as Review } from "../../../supabase/functions/_shared/extractionReview";
import { fieldsFromReview } from "../../../supabase/functions/_shared/reviewProjection";
import { validateExtractResult } from "@/lib/ai/validate";
import { retirementRange } from "@/components/why/retirementFormat";

interface Panel {
  /** The offer on the stub when the panel opened. */
  for: Offer | null;
  kind: "read" | "edit";
  /** Which header button opened the flow; focus returns to it. */
  origin: "read" | "edit";
  /** The reader's draft and marks, when the editor opened from a letter. */
  review?: LetterReview;
}

type NumericKey = {
  [K in keyof CalcResult]-?: NonNullable<CalcResult[K]> extends number ? K : never;
}[keyof CalcResult];

/** Part of a label that reflects an election: carbon when the recommendation changed it. */
function Elected({ children, changed }: { children: ReactNode; changed: boolean }) {
  return changed ? <span className="text-carbon">{children}</span> : <>{children}</>;
}

function StubHeader({
  view,
  headingId,
  action,
}: {
  view: StubView;
  headingId: string;
  /** "Upload documents" and "Edit offer" (or "Fill in offer"), with "Offer saved" after a save. */
  action?: ReactNode;
}) {
  const position = `Offer ${view.slot + 1} of 2`;
  return (
    <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1">
      <h2 id={headingId} className="m-0">
        {view.offer ? view.offer.employer : position}
      </h2>
      {view.offer ? <span className="text-sm text-ink-soft">{position}</span> : <span />}
      {view.offer ? (
        <span className="col-span-2 text-sm text-ink-soft">{placeText(view.offer)}</span>
      ) : null}
      <span className="col-span-2 mt-1">{action}</span>
    </div>
  );
}

function FilledStub({
  view,
  result,
  corrected,
}: {
  view: StubView & { offer: NonNullable<StubView["offer"]> };
  result: OfferResult;
  corrected: boolean;
}) {
  const { offer, divisor } = view;
  const selectedD = result.default;
  const selectedR = corrected ? (view.calc ?? result.recommended) : result.recommended;
  const selectedNow = view.calc ?? (corrected ? selectedR : selectedD);
  const d = divisor !== 1 ? (selectedD.regularPay ?? selectedD) : selectedD;
  const r = divisor !== 1 ? (selectedR.regularPay ?? selectedR) : selectedR;
  const now = divisor !== 1 ? (selectedNow.regularPay ?? selectedNow) : selectedNow;
  const perPaycheck = divisor !== 1;

  const amount = (key: NumericKey, sign = 1) =>
    key === "employerMatch" &&
    now.retirementFunding?.components.some((c) => c.kind === "match" && c.baseline === null) ? (
      <span>Unknown</span>
    ) : now.cashPayUnknown && key !== "grossPay" ? (
      <span>Unknown</span>
    ) : corrected && d.cashPayUnknown ? (
      <Amount value={(sign * (r[key] ?? 0)) / divisor} cents={perPaycheck} />
    ) : (
      <Amount
        value={(sign * (d[key] ?? 0)) / divisor}
        next={(sign * (r[key] ?? 0)) / divisor}
        corrected={corrected}
        cents={perPaycheck}
      />
    );
  const changed = (key: keyof CalcResult) => corrected && d[key] !== r[key];

  const plan = offer.healthPlans.find((p) => p.id === now.planId);
  const planDominated = result.dominatedPlanIds.includes(now.planId);
  const matchUnclaimed = now.employerMatch + 0.5 < fullMatchDollars(offer);
  const showHsa = d.employeeHsa > 0 || r.employeeHsa > 0;
  const showHsaDeposit = d.employerHsa > 0 || r.employerHsa > 0;
  const showMatch = d.employerMatch > 0 || r.employerMatch > 0 || result.matchCapPct > 0;
  const stateTax = now.stateIncomeTax;

  return (
    <>
      {perPaycheck && (
        <p className="m-0 mb-2 text-sm text-ink-soft">
          {selectedNow.bonuses ? "Regular salary per paycheck" : "Per paycheck"}, {offer.payPeriods}{" "}
          paychecks a year
        </p>
      )}
      <dl className="m-0">
        {now.bonuses ? (
          <>
            <LineItem label="Base salary" amount={<Amount value={offer.salary / divisor} />} />
            {now.bonuses.items.map((b) => (
              <LineItem
                key={b.id}
                label={`${b.name}${b.atRisk ? " (at risk)" : ""}`}
                amount={<Amount value={b.gross} />}
              />
            ))}
          </>
        ) : null}
        <LineItem label="Gross pay" amount={amount("grossPay")} />
        <LineItem
          label={
            <>
              401(k),{" "}
              <Elected changed={changed("accountType")}>{accountLabel(now.accountType)}</Elected>{" "}
              <Elected changed={changed("employeePct")}>{now.employeePct}%</Elected>
            </>
          }
          amount={amount("employee401k")}
          note={now.hitsLimit401k ? limitNote() : undefined}
        />
        <LineItem
          label={
            <>
              Health plan:{" "}
              <Elected changed={changed("planId")}>
                {plan?.name ??
                  (now.planId === WAIVED_PLAN_ID
                    ? "Employer coverage waived"
                    : now.planId === UNKNOWN_PLAN_ID
                      ? "Default needs confirmation"
                      : now.planId)}
              </Elected>
            </>
          }
          amount={amount("healthPremium")}
          stamp={planDominated ? <Stamp kind="dominated" /> : undefined}
        />
        {showHsa && <LineItem label="HSA contribution" amount={amount("employeeHsa")} />}
        <LineItem
          label="Federal income tax"
          amount={amount("federalIncomeTax")}
          note={federalNote(now.federalMarginalRate, now.federalAverageRateOnJob)}
        />
        <LineItem label="Social Security" amount={amount("socialSecurity")} />
        <LineItem label="Medicare" amount={amount("medicare")} />
        <LineItem
          label={stateTaxRowLabel(offer, stateTax)}
          amount={amount("stateIncomeTax")}
          note={stateTaxNote(offer) ?? undefined}
        />
        <LineItem
          label="County/city income tax"
          amount={amount("localIncomeTax")}
          note={
            offer.localTax
              ? `Manual ${Number((offer.localTax.rate * 100).toFixed(4))}% estimate on ${LOCAL_TAX_BASES.find((b) => b.value === offer.localTax!.basis)?.label.toLowerCase()}.`
              : "Local tax not entered; this estimate uses $0. Add a rate in Edit offer if county/city tax applies."
          }
        />
        <LineItem
          variant="total"
          rule="heavy"
          label="Net pay"
          amount={amount("netPay")}
          note="Take-home cash after the taxes and payroll deductions above. Medical bills come out of this cash."
        />
      </dl>

      <h3 className="mb-1 mt-6 text-base font-semibold">Employer adds (not in your pay)</h3>
      <dl className="m-0">
        {now.retirementFunding &&
        (d.retirementFunding!.fixed > 0 || r.retirementFunding!.fixed > 0) ? (
          <LineItem
            label="Fixed retirement contribution"
            amount={
              <Amount
                value={d.retirementFunding!.fixed / divisor}
                next={r.retirementFunding!.fixed / divisor}
                corrected={corrected}
                cents={perPaycheck}
              />
            }
            note="Confirmed fixed employer funding; no employee contribution required. Check each component's vesting below."
          />
        ) : null}
        {showMatch && (
          <LineItem
            label="401(k) match"
            amount={amount("employerMatch")}
            stamp={matchUnclaimed ? <Stamp kind="match-not-claimed" /> : undefined}
            note={
              now.retirementFunding
                ? "Earned matching only. Check each contribution's vesting in the retirement details."
                : vestingNote(offer.retirement.vesting)
            }
          />
        )}
        {showHsaDeposit && (
          <LineItem
            label="HSA deposit"
            amount={now.hsaFundingUnknown ? <span>Unknown</span> : amount("employerHsa")}
          />
        )}
      </dl>
      {now.retirementFunding?.components.some((c) => c.kind === "discretionary") ? (
        <p className="text-sm">
          Possible discretionary retirement funding:{" "}
          {retirementRange(
            now.retirementFunding.discretionaryMin,
            now.retirementFunding.discretionaryMax,
          )}{" "}
          per year. At risk; excluded from baseline totals and the 15% target.
        </p>
      ) : null}
      <h3 className="mb-1 mt-6 text-base font-semibold">Cash plus savings</h3>
      <dl className="m-0">
        <LineItem
          rule="light"
          label="Savings in your name, after future tax"
          amount={amount("savingsAfterFutureTax")}
          note={`Your contributions plus the employer's; these are savings, not take-home cash. Traditional retirement dollars use an assumed ${Number(((now.assumedRetirementTaxRate ?? RETIREMENT_TAX_RATE) * 100).toFixed(2))}% future combined tax rate. Change it in the Roth comparison.`}
        />
        <LineItem
          label={now.planId === WAIVED_PLAN_ID ? "Expected health costs" : "Expected medical bills"}
          amount={now.medicalCostUnknown ? <span>Unknown</span> : amount("expectedOutOfPocket", -1)}
        />
        <LineItem
          variant="grand"
          rule="heavy"
          label={perPaycheck ? "Your bottom line per paycheck" : "Your yearly bottom line"}
          amount={now.medicalCostUnknown ? <span>Incomplete</span> : amount("bottomLine")}
        />
      </dl>
      <p className="m-0 mt-3 text-sm text-ink-soft">
        Estimated bottom line = take-home cash + savings after assumed future tax − expected medical
        bills. This includes savings and assumes you keep all baseline employer retirement funding;
        leaving before vesting can reduce it.
        {perPaycheck
          ? " Medical costs and savings are averaged across paychecks; this total is not your paycheck deposit."
          : " This total is not cash available to spend."}
      </p>
    </>
  );
}

/** A blank amount: the line a value would be written on, hidden from screen readers. */
function BlankAmount() {
  return <span aria-hidden="true" className="inline-block w-24 border-b border-ink-soft" />;
}

/**
 * An empty stub (harness/DESIGN.md "Empty and error states"): one sentence of direction,
 * then the stub's line labels with blank amounts, so the page still reads as a pay stub.
 */
function EmptyStub({ perPaycheck }: { perPaycheck: boolean }) {
  const blank = <BlankAmount />;
  return (
    <>
      <p className="m-0 mb-3">
        Upload documents, fill in an offer, or load a sample to get started.
      </p>
      <div className="text-ink-soft" data-testid="empty-stub-lines">
        <dl className="m-0">
          <LineItem label="Gross pay" amount={blank} />
          <LineItem label="401(k)" amount={blank} />
          <LineItem label="Health plan" amount={blank} />
          <LineItem label="Federal income tax" amount={blank} />
          <LineItem label="Social Security" amount={blank} />
          <LineItem label="Medicare" amount={blank} />
          <LineItem label="State income tax" amount={blank} />
          <LineItem label="County/city income tax" amount={blank} />
          <LineItem variant="total" rule="heavy" label="Net pay" amount={blank} />
        </dl>
        <h3 className="mb-1 mt-6 text-base font-semibold">Employer adds (not in your pay)</h3>
        <dl className="m-0">
          <LineItem label="401(k) match" amount={blank} />
          <LineItem rule="light" label="Expected medical bills" amount={blank} />
          <LineItem
            variant="grand"
            rule="heavy"
            label={perPaycheck ? "Your bottom line per paycheck" : "Your yearly bottom line"}
            amount={blank}
          />
        </dl>
      </div>
    </>
  );
}

/**
 * One stub: filled from the engine, the engine's error, empty, or in edit mode. "Save
 * offer" writes the offer to the store and the header then reads "Offer saved" until the
 * offer changes again (another save, a sample, or Clear offers).
 */
export function OfferStub({
  view,
  corrected,
  perPaycheck = false,
  coverage = "self",
  onSave,
}: {
  view: StubView;
  corrected: boolean;
  /** Only used by the empty stub's bottom-line label; a filled stub reads its divisor. */
  perPaycheck?: boolean;
  coverage?: CoverageTier;
  onSave: (offer: Offer, review?: Review) => void;
}) {
  const headingId = `offer-stub-${view.slot + 1}`;
  const { offer, result, error } = view;
  // A panel belongs to the offer it opened on: loading a sample or clearing closes it.
  // "read" is the letter panel; "edit" is the editor, in its review state after a letter.
  const [panel, setPanel] = useState<Panel | null>(null);
  const open = panel !== null && panel.for === offer ? panel : null;
  const [savedOffer, setSavedOffer] = useState<Offer | null>(null);
  const justSaved = savedOffer !== null && savedOffer === offer;
  const changedCoverageReview =
    view.review && view.review.coverage !== coverage
      ? { ...view.review, coverage, confirmed: false }
      : null;
  const changedFields = changedCoverageReview
    ? validateExtractResult({ fields: fieldsFromReview(changedCoverageReview) })
    : null;
  const coverageDraft =
    changedFields && changedCoverageReview
      ? draftFromLetter(changedFields.fields, view.slot, changedCoverageReview)
      : null;
  const buttons = { read: useRef<HTMLButtonElement>(null), edit: useRef<HTMLButtonElement>(null) };
  const returnFocus = useRef<"read" | "edit" | null>(null);

  useEffect(() => {
    // Back from a panel: focus the button that opened it.
    if (!open && returnFocus.current) {
      buttons[returnFocus.current].current?.focus();
      returnFocus.current = null;
    }
  });

  const leave = () => {
    returnFocus.current = open?.origin ?? "edit";
    setPanel(null);
  };

  // Both stubs have the same two buttons, so each one is described by its stub's heading
  // (the employer, or "Offer N of 2") to tell them apart in a screen reader's list.
  const button = "h-10 border border-ink bg-stub px-3 font-semibold";
  const action = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {open ? null : (
        <>
          <button
            ref={buttons.read}
            type="button"
            onClick={() => setPanel({ for: offer, kind: "read", origin: "read" })}
            aria-describedby={headingId}
            className={button}
          >
            Upload documents
          </button>
          <button
            ref={buttons.edit}
            type="button"
            onClick={() => setPanel({ for: offer, kind: "edit", origin: "edit" })}
            aria-describedby={headingId}
            className={button}
          >
            {offer ? "Edit offer" : "Fill in offer"}
          </button>
        </>
      )}
      {/* Always mounted, so the change to "Offer saved" is announced. */}
      <span role="status" className="text-sm font-semibold text-carbon">
        {justSaved && !open ? "Offer saved" : ""}
      </span>
    </span>
  );

  return (
    <StubShell aria-labelledby={headingId} data-slot={view.slot}>
      <StubHeader view={view} headingId={headingId} action={action} />
      {open?.kind === "read" ? (
        <LetterReader
          slot={view.slot}
          coverage={coverage}
          onRead={(review) => setPanel({ for: offer, kind: "edit", origin: "read", review })}
          onCancel={leave}
        />
      ) : open ? (
        <OfferEditor
          key={coverage}
          initial={{
            ...(open.review?.draft ??
              coverageDraft?.draft ??
              (offer ? draftFromOffer(offer) : blankDraft(view.slot))),
            ...(offer?.localTax
              ? {
                  localTaxPct: draftFromOffer(offer).localTaxPct!,
                  localTaxBasis: offer.localTax.basis,
                  localTaxExact: offer.localTax.rate,
                }
              : {}),
          }}
          coverage={coverage}
          marks={open.review?.marks ?? coverageDraft?.marks}
          extraction={open.review?.extraction ?? changedCoverageReview ?? view.review ?? undefined}
          onSave={(next, review) => {
            onSave(next, review);
            setSavedOffer(next);
            leave();
          }}
          onCancel={leave}
        />
      ) : offer && result && view.calc ? (
        <>
          {view.limitations?.length ? (
            <div className="mb-4 border-l-2 border-correction pl-3 text-sm">
              <p className="m-0 font-semibold">Partial estimate</p>
              <p className="m-0 mt-1">
                Some recorded benefits or conditions are outside these totals. Review the confirmed
                terms below before comparing offers.
              </p>
              <ul className="mt-2 mb-0 space-y-1 pl-5">
                {view.limitations.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <FilledStub view={{ ...view, offer }} result={result} corrected={corrected} />
          {view.review ? (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold">
                Review confirmed terms and estimate coverage
              </summary>
              <ExtractionReview review={view.review} readOnly />
            </details>
          ) : null}
        </>
      ) : error ? (
        <p className="m-0 text-correction">{error}</p>
      ) : (
        <EmptyStub perPaycheck={perPaycheck} />
      )}
      {!open && offer ? <RewardsSummary view={view} /> : null}
    </StubShell>
  );
}

/**
 * Both stubs with the perforation between them: side by side from lg, stacked below
 * (side by side at 768 leaves ~345px stubs where most labels wrap).
 */
export function OfferStubs() {
  const { state, view, dispatch } = useDecoder();
  const corrected = state.electionsMode !== "default";
  const perPaycheck = state.periodMode === "perPaycheck";
  const save = (slot: 0 | 1) => (offer: Offer, review?: Review) =>
    dispatch({ type: "setOffer", slot, offer, review });
  return (
    <div className="mt-8 flex flex-col items-stretch lg:flex-row" data-testid="offer-stubs">
      <OfferStub
        view={view.stubs[0]}
        coverage={state.profile.coverage}
        corrected={corrected}
        perPaycheck={perPaycheck}
        onSave={save(0)}
      />
      <Perforation orientation="horizontal" className="lg:hidden" />
      <Perforation orientation="vertical" className="hidden lg:flex" />
      <OfferStub
        view={view.stubs[1]}
        coverage={state.profile.coverage}
        corrected={corrected}
        perPaycheck={perPaycheck}
        onSave={save(1)}
      />
    </div>
  );
}
