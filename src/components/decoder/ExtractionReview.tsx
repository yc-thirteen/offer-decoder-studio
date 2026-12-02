import { useId, useState } from "react";
import {
  BENEFIT_CATEGORIES,
  CATEGORY_KEYS,
  EMPTY_CONTEXT,
  categoryStatus,
  displayTermValue,
  effectiveValue,
  reviewLimitations,
  reviewQuestions,
  type BenefitCategory,
  type ExtractionReview as Review,
  type ReviewTerm,
  type TermValue,
} from "../../../supabase/functions/_shared/extractionReview";

const CONTROL = "min-h-10 w-full min-w-0 border border-ink bg-stub px-2 text-carbon";
const BUTTON = "min-h-10 border border-ink bg-stub px-3 text-sm";

function ValueEditor({
  term,
  onChange,
}: {
  term: ReviewTerm;
  onChange: (value: TermValue) => void;
}) {
  const value = effectiveValue(term);
  const shape = value ?? term.value;
  const id = useId();
  if (term.category === "medical" && term.field === "name")
    return (
      <p className="m-0 text-xs text-ink-soft">
        Edit the plan name in Health plans below. This entry preserves its original source name and
        evidence.
      </p>
    );
  const numeric = (label: string, n: number | null, change: (n: number | null) => void) => (
    <label className="block min-w-0 text-xs text-ink-soft">
      {label}
      <input
        type="number"
        step="any"
        className={CONTROL}
        value={n ?? ""}
        onChange={(e) => change(e.target.value === "" ? null : Number(e.target.value))}
      />
    </label>
  );
  if (typeof shape === "boolean" || term.unit === "boolean")
    return (
      <label className="block text-xs text-ink-soft">
        Corrected value
        <select
          className={CONTROL}
          value={value === null ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "true")}
        >
          <option value="">Unknown</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      </label>
    );
  if (Array.isArray(shape))
    return (
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="text-xs">Match tiers</legend>
        {shape.map((tier, i) => (
          <div key={i} className="mt-2 grid grid-cols-2 gap-2">
            {numeric(`Employer match %, tier ${i + 1}`, tier.rate * 100, (n) =>
              onChange(shape.map((t, j) => (j === i ? { ...t, rate: (n ?? 0) / 100 } : t))),
            )}
            {numeric(`Through % of pay, tier ${i + 1}`, tier.upToPct, (n) =>
              onChange(shape.map((t, j) => (j === i ? { ...t, upToPct: n ?? 0 } : t))),
            )}
            <button
              type="button"
              className={BUTTON}
              onClick={() => onChange(shape.filter((_, j) => i !== j))}
            >
              Remove tier {i + 1}
            </button>
          </div>
        ))}
        <button
          type="button"
          className={`${BUTTON} mt-2`}
          onClick={() =>
            onChange([...shape, { rate: 1, upToPct: (shape.at(-1)?.upToPct ?? 0) + 1 }])
          }
        >
          Add tier
        </button>
      </fieldset>
    );
  if (shape && typeof shape === "object" && "min" in shape)
    return (
      <div className="grid grid-cols-2 gap-2">
        {numeric("Minimum", shape.min, (n) => onChange(n === null ? null : { ...shape, min: n }))}
        {numeric("Maximum", shape.max, (n) => onChange(n === null ? null : { ...shape, max: n }))}
      </div>
    );
  if (shape && typeof shape === "object" && "type" in shape)
    return (
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="text-xs">Vesting schedule</legend>
        <label className="block text-xs text-ink-soft">
          Vesting type
          <select
            className={CONTROL}
            value={shape.type}
            onChange={(e) =>
              onChange(
                e.target.value === "immediate"
                  ? { type: "immediate" }
                  : e.target.value === "cliff"
                    ? { type: "cliff", years: 3 }
                    : { type: "graded", schedule: [{ year: 1, pct: 100 }] },
              )
            }
          >
            <option value="immediate">Immediate</option>
            <option value="cliff">Cliff</option>
            <option value="graded">Graded</option>
          </select>
        </label>
        {shape.type === "cliff"
          ? numeric("Years until vested", shape.years, (n) => onChange({ ...shape, years: n ?? 0 }))
          : null}
        {shape.type === "graded" ? (
          <>
            {shape.schedule.map((step, i) => (
              <div key={i} className="mt-2 grid grid-cols-2 gap-2">
                {numeric(`Service year ${i + 1}`, step.year, (n) =>
                  onChange({
                    ...shape,
                    schedule: shape.schedule.map((s, j) => (i === j ? { ...s, year: n ?? 0 } : s)),
                  }),
                )}
                {numeric(`Vested % at step ${i + 1}`, step.pct, (n) =>
                  onChange({
                    ...shape,
                    schedule: shape.schedule.map((s, j) => (i === j ? { ...s, pct: n ?? 0 } : s)),
                  }),
                )}
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() =>
                    onChange({ ...shape, schedule: shape.schedule.filter((_, j) => i !== j) })
                  }
                >
                  Remove step {i + 1}
                </button>
              </div>
            ))}
            <button
              type="button"
              className={`${BUTTON} mt-2`}
              onClick={() =>
                onChange({
                  ...shape,
                  schedule: [
                    ...shape.schedule,
                    { year: (shape.schedule.at(-1)?.year ?? 0) + 1, pct: 100 },
                  ],
                })
              }
            >
              Add vesting step
            </button>
          </>
        ) : null}
      </fieldset>
    );
  if (
    typeof shape === "number" ||
    ["dollars", "percent", "fraction", "count"].includes(term.unit)
  ) {
    const number = typeof value === "number" ? value : null;
    return numeric(
      term.unit === "fraction" || term.unit === "percent"
        ? "Corrected percentage"
        : "Corrected value",
      number === null ? null : term.unit === "fraction" ? number * 100 : number,
      (n) => onChange(n === null ? null : term.unit === "fraction" ? n / 100 : n),
    );
  }
  return (
    <label htmlFor={id} className="block text-xs text-ink-soft">
      Corrected value
      <textarea
        id={id}
        rows={2}
        className={`${CONTROL} py-2`}
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value || null)}
      />
    </label>
  );
}

function TermRow({
  term,
  change,
  readOnly,
}: {
  term: ReviewTerm;
  change: (next: ReviewTerm) => void;
  readOnly: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const value = effectiveValue(term);
  const corrected = Object.hasOwn(term, "editedValue") || !!term.originalContext;
  const correct = (next: TermValue) =>
    change({ ...term, editedValue: next, resolved: next !== null });
  const context = [
    term.context.coverage !== "unspecified" ? term.context.coverage.replaceAll("_", " + ") : "",
    term.context.network === "in"
      ? "In network"
      : term.context.network === "out"
        ? "Out of network"
        : "",
    term.context.frequency !== "unspecified" ? `Per ${term.context.frequency}` : "",
    term.context.year,
    term.context.basis,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="min-w-0 border-t border-ink py-3 text-sm">
      <p className="m-0 break-words font-semibold">
        {term.benefit} — {term.label}
      </p>
      <p className="m-0 mt-1 break-words text-carbon">
        {term.status === "none" && !corrected
          ? "Explicitly none"
          : displayTermValue(value, term.unit)}
        {corrected ? <span className="ml-2 text-xs">You edited this</span> : null}
        {term.selection === "use" ? (
          <span className="ml-2 text-xs">Selected for calculator</span>
        ) : null}
        {term.selection === "exclude" ? (
          <span className="ml-2 text-xs text-correction">Excluded from estimate</span>
        ) : null}
        {term.bonusModeled ? (
          <span className="ml-2 text-xs">Mapped to confirmed bonus options</span>
        ) : null}
        {term.defaultModeled ? (
          <span className="ml-2 text-xs">Mapped to no-action rules</span>
        ) : null}
        {term.retirementModeled ? (
          <span className="ml-2 text-xs">Included through confirmed retirement components</span>
        ) : null}
      </p>
      {context ? <p className="m-0 mt-1 text-xs text-ink-soft">{context}</p> : null}
      {term.context.condition ? (
        <p className="m-0 mt-1 break-words">Condition: {term.context.condition}</p>
      ) : null}
      {term.status === "conflict" && !term.resolved ? (
        <div className="mt-2 border-l-2 border-correction pl-2">
          <p className="m-0 text-correction">
            Sources disagree. Choose the applicable value or enter a correction.
          </p>
          {term.alternatives?.map((v, i) => (
            <p key={i} className="m-0 mt-1">
              {displayTermValue(v, term.unit)}{" "}
              {!readOnly ? (
                <button type="button" className={`${BUTTON} ml-2`} onClick={() => correct(v)}>
                  Use value {i + 1}
                </button>
              ) : null}
            </p>
          ))}
        </div>
      ) : null}
      {term.evidence.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs">Source evidence</summary>
          {term.evidence.map((e, i) => (
            <blockquote key={i} className="mx-0 my-2 min-w-0 border-l-2 border-ink pl-2">
              <p className="m-0 text-xs font-semibold">
                {e.document === "offerLetter" ? "Offer letter" : "Benefits guide"}
                {e.page === null ? " · page unavailable" : ` · PDF page ${e.page}`}
              </p>
              <p className="m-0 mt-1 whitespace-pre-wrap break-words text-xs">{e.quote}</p>
            </blockquote>
          ))}
          {corrected ? (
            <p className="m-0 text-xs text-ink-soft">
              Original extraction: {displayTermValue(term.value, term.unit)}. Source evidence is
              preserved.
            </p>
          ) : null}
        </details>
      ) : (
        <p className="m-0 mt-1 text-xs text-ink-soft">
          {corrected
            ? "User supplied; no document citation."
            : "This reader supplied no verifiable source excerpt."}
        </p>
      )}
      {!readOnly ? (
        <details className="mt-2" onToggle={(e) => setEditing(e.currentTarget.open)}>
          <summary className="cursor-pointer text-xs">Correct or select this term</summary>
          {editing ? (
            <div className="mt-2 grid min-w-0 gap-3">
              <ValueEditor term={term} onChange={correct} />
              {term.category === "medical" ? (
                <>
                  <label className="text-xs text-ink-soft">
                    Quoted premium frequency
                    <select
                      className={CONTROL}
                      value={term.context.frequency}
                      onChange={(e) =>
                        change({
                          ...term,
                          originalContext: term.originalContext ?? term.context,
                          context: {
                            ...term.context,
                            frequency: e.target.value as ReviewTerm["context"]["frequency"],
                          },
                        })
                      }
                    >
                      <option value="unspecified">Not stated</option>
                      <option value="year">Annual</option>
                      <option value="month">Monthly</option>
                      <option value="paycheck">Per paycheck</option>
                      <option value="once">One time</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    className={BUTTON}
                    onClick={() => change({ ...term, selection: "use" })}
                  >
                    Use this value in calculator
                  </button>
                </>
              ) : null}
              <label className="text-xs text-ink-soft">
                Condition or applicability note
                <textarea
                  rows={2}
                  className={`${CONTROL} py-2`}
                  value={term.context.condition}
                  onChange={(e) =>
                    change({
                      ...term,
                      originalContext: term.originalContext ?? term.context,
                      context: { ...term.context, condition: e.target.value },
                    })
                  }
                />
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={term.selection === "exclude"}
                  onChange={(e) => {
                    const next = { ...term };
                    if (e.target.checked) next.selection = "exclude";
                    else delete next.selection;
                    change(next);
                  }}
                />
                Exclude this term from the estimate; keep it in the review
              </label>
            </div>
          ) : null}
        </details>
      ) : null}
    </div>
  );
}

function CategorySection({
  category,
  review,
  readOnly,
  update,
}: {
  category: BenefitCategory;
  review: Review;
  readOnly: boolean;
  update: (term: ReviewTerm) => void;
}) {
  const [open, setOpen] = useState(false);
  const terms = review.terms.filter((t) => t.category === category);
  return (
    <details
      className="min-w-0 border-t border-ink py-2"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm">
        <span className="font-semibold">{BENEFIT_CATEGORIES[category]}</span>
        <span className="ml-2 text-xs text-ink-soft">{categoryStatus(review, category)}</span>
      </summary>
      {open ? (
        terms.length ? (
          terms.map((term) => (
            <TermRow key={term.id} term={term} change={update} readOnly={readOnly} />
          ))
        ) : (
          <p className="m-0 mt-2 text-sm text-ink-soft">
            {review.legacy
              ? "This category was not checked by the older reader."
              : "Not found in the supplied documents. Add it if you have the terms."}
          </p>
        )
      ) : null}
    </details>
  );
}

export function ExtractionReview({
  review,
  onChange,
  readOnly = false,
}: {
  review: Review;
  onChange?: (next: Review) => void;
  readOnly?: boolean;
}) {
  const [category, setCategory] = useState<BenefitCategory>("retirement_fixed");
  const [benefit, setBenefit] = useState("");
  const [description, setDescription] = useState("");
  const limitations = reviewLimitations(review);
  const questions = reviewQuestions(review);
  const update = (term: ReviewTerm) => {
    const terms = review.terms.map((t) => {
      if (t.id === term.id) return term;
      if (
        term.selection === "use" &&
        t.selection === "use" &&
        t.category === term.category &&
        t.benefit === term.benefit &&
        t.field === term.field
      ) {
        const next = { ...t };
        delete next.selection;
        return next;
      }
      return t;
    });
    onChange?.({ ...review, terms, confirmed: false });
  };
  return (
    <div className="my-4 min-w-0 border-2 border-ink p-3" data-testid="extraction-review">
      <h3 className="m-0 text-base font-semibold">
        {readOnly ? "Confirmed document terms" : "Check extracted terms"}
      </h3>
      <p className="m-0 mt-1 text-sm">
        Every category is listed below. “Not found” means the documents did not establish the
        benefit; it does not mean none is offered.
      </p>
      {review.legacy ? (
        <p className="m-0 mt-2 text-sm text-correction">
          This reader returned the older extraction format. The expanded checklist and page evidence
          are unavailable. Add missing benefits manually or use the updated cloud reader.
        </p>
      ) : null}
      {review.medicalPlanIdentity ? (
        <div className="mt-3 border-l-2 border-correction pl-3 text-sm" role="status">
          <p className="m-0 font-semibold">
            {review.medicalPlanIdentity.confirmed
              ? "Medical plan inventory checked manually"
              : "Check medical plan names before calculating"}
          </p>
          <p className="m-0 mt-1">
            All document sections were read, but the reader could not finish matching plan names.
            Source names and evidence are preserved: {review.medicalPlanIdentity.names.join(", ")}.
            {review.medicalPlanIdentity.confirmed
              ? " You confirmed the plan entries and their terms."
              : " Check the Health plans below, remove duplicate entries, and confirm the medical plan inventory at the end of the form. Recommendations are unavailable until then."}
          </p>
        </div>
      ) : null}
      <p className="m-0 mt-2 text-xs text-ink-soft">
        Calculator fields below use the selected coverage and in-network medical costs. Select the
        applicable premium when rates depend on incentives or household composition.
      </p>
      {questions.length ? (
        <div className="mt-3 border-l-2 border-correction pl-2">
          <p className="m-0 text-sm font-semibold">Needs your attention</p>
          <ul className="mb-0 mt-1 space-y-1 pl-4 text-xs">
            {questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <dl className="my-3 space-y-2 text-sm">
        <div>
          <dt className="font-semibold">Medical plans found</dt>
          <dd className="m-0 break-words">
            {[
              ...new Set(
                review.terms.filter((t) => t.category === "medical").map((t) => t.benefit),
              ),
            ].join(", ") || "Not found"}
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Employer retirement terms</dt>
          <dd className="m-0 break-words">
            {review.terms
              .filter(
                (t) =>
                  ["retirement_fixed", "retirement_match", "retirement_discretionary"].includes(
                    t.category,
                  ) && !["rothAvailable"].includes(t.field),
              )
              .map(
                (t) =>
                  `${t.benefit}: ${displayTermValue(effectiveValue(t), t.unit)}${t.context.condition ? ` (${t.context.condition})` : ""}`,
              )
              .join("; ") || "Not found"}
          </dd>
        </div>
      </dl>
      <div className="mt-3">
        {CATEGORY_KEYS.map((key) => (
          <CategorySection
            key={key}
            category={key}
            review={review}
            readOnly={readOnly}
            update={update}
          />
        ))}
      </div>
      {limitations.length ? (
        <div className="mt-3 border-t-2 border-ink pt-3">
          <p className="m-0 text-sm font-semibold">Coverage of this estimate</p>
          <ul className="mb-0 mt-2 space-y-1 pl-5 text-xs">
            {limitations.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {!readOnly ? (
        <details className="mt-3 border-t border-ink pt-3">
          <summary className="cursor-pointer text-sm font-semibold">Add a missed benefit</summary>
          <div className="mt-3 grid gap-3">
            <label className="text-xs text-ink-soft">
              Benefit category
              <select
                className={CONTROL}
                value={category}
                onChange={(e) => setCategory(e.target.value as BenefitCategory)}
              >
                {CATEGORY_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {BENEFIT_CATEGORIES[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-ink-soft">
              Benefit or plan name
              <input
                className={CONTROL}
                value={benefit}
                onChange={(e) => setBenefit(e.target.value)}
              />
            </label>
            <label className="text-xs text-ink-soft">
              Terms, amount, and conditions
              <textarea
                rows={3}
                className={`${CONTROL} py-2`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <p className="m-0 text-xs text-ink-soft">
              New medical plans also need their calculator fields in Health plans below. Additional
              benefit descriptions stay recorded even when their value is outside the estimate.
            </p>
            <button
              type="button"
              disabled={!benefit.trim() || !description.trim()}
              className={`${BUTTON} disabled:text-ink-soft`}
              onClick={() => {
                onChange?.({
                  ...review,
                  confirmed: false,
                  terms: [
                    ...review.terms,
                    {
                      id: `user-${Date.now()}-${review.terms.length}`,
                      category,
                      benefit: benefit.trim(),
                      field: "additionalTerm",
                      label: "Additional terms",
                      status: "found",
                      value: null,
                      editedValue: description.trim(),
                      unit: "text",
                      context: { ...EMPTY_CONTEXT },
                      evidence: [],
                      resolved: true,
                    },
                  ],
                });
                setBenefit("");
                setDescription("");
              }}
            >
              Add benefit to review
            </button>
          </div>
        </details>
      ) : null}
    </div>
  );
}
