/** Bridges editable review evidence to the existing calculator form without losing manual edits. */
import {
  effectiveValue,
  normalizeName,
  needsPlanIdentityReview,
  type ExtractionReview,
  type ReviewTerm,
  type TermValue,
} from "../../../supabase/functions/_shared/extractionReview";
import {
  fieldsFromReview,
  reviewFromLegacy,
  type LegacyFields,
} from "../../../supabase/functions/_shared/reviewProjection";
import { validateExtractResult } from "@/lib/ai/validate";
import type { Offer } from "@/lib/engine";
import { draftFromLetter } from "./letterDraft";
import type { OfferDraft } from "./offerDraft";
import { modeledRetirementValue } from "./retirementDraft";

/** Apply only changed projections; retain unrelated manual form edits. */
export function applyReviewToDraft(
  before: ExtractionReview,
  after: ExtractionReview,
  draft: OfferDraft,
  slot: 0 | 1,
): OfferDraft {
  const convert = (review: ExtractionReview) => {
    // Diff source facts, not the confirmation gate: resetting a gate must not erase manual fields.
    const { medicalPlanIdentity: _identity, ...sourceFacts } = review;
    const response = validateExtractResult({ fields: fieldsFromReview(sourceFacts) });
    return response ? draftFromLetter(response.fields, slot, review)?.draft : undefined;
  };
  const old = convert(before);
  const next = convert(after);
  if (!old || !next) return draft;
  const result = { ...draft };
  const comparable = (value: unknown) =>
    JSON.stringify(value, (key, v) => (key === "key" ? undefined : v));
  for (const key of Object.keys(next) as (keyof OfferDraft)[]) {
    if (
      key === "plans" ||
      key === "retirementComponents" ||
      key === "bonuses" ||
      key === "defaults"
    )
      continue;
    if (comparable(old[key]) !== comparable(next[key])) Object.assign(result, { [key]: next[key] });
  }
  result.plans = draft.plans.map((p) => {
    const previous = old.plans.find(
      (x) => x.id === p.id || normalizeName(x.name) === normalizeName(p.name),
    );
    const changed = next.plans.find(
      (x) => x.id === p.id || normalizeName(x.name) === normalizeName(p.name),
    );
    if (!previous || !changed) return p;
    const plan = { ...p };
    for (const key of Object.keys(changed) as (keyof typeof changed)[])
      if (key !== "id" && JSON.stringify(previous[key]) !== JSON.stringify(changed[key]))
        Object.assign(plan, { [key]: changed[key] });
    return plan;
  });
  for (const p of next.plans)
    if (
      !old.plans.some((x) => normalizeName(x.name) === normalizeName(p.name)) &&
      !result.plans.some((x) => normalizeName(x.name) === normalizeName(p.name))
    )
      result.plans.push(p);
  if (next.retirementComponents || old.retirementComponents) {
    const previous = old.retirementComponents ?? [],
      updated = next.retirementComponents ?? [];
    const current = draft.retirementComponents ?? [];
    result.retirementComponents = current
      .filter((c) => !previous.some((p) => p.id === c.id) || updated.some((p) => p.id === c.id))
      .map((c) => {
        const a = previous.find((p) => p.id === c.id),
          b = updated.find((p) => p.id === c.id);
        if (!a || !b) return c;
        const merged = { ...c };
        for (const key of Object.keys(b) as (keyof typeof b)[])
          if (key !== "id" && comparable(a[key]) !== comparable(b[key]))
            Object.assign(merged, { [key]: b[key] });
        return merged;
      });
    for (const c of updated)
      if (
        !previous.some((p) => p.id === c.id) &&
        !result.retirementComponents.some((p) => p.id === c.id)
      )
        result.retirementComponents.push(c);
  }
  if (next.bonuses || old.bonuses) {
    const previous = old.bonuses ?? [],
      updated = next.bonuses ?? [];
    result.bonuses = (draft.bonuses ?? [])
      .filter((c) => !previous.some((p) => p.id === c.id) || updated.some((p) => p.id === c.id))
      .map((c) => {
        const a = previous.find((p) => p.id === c.id),
          b = updated.find((p) => p.id === c.id);
        if (!a || !b) return c;
        const merged = { ...c };
        for (const key of Object.keys(b) as (keyof typeof b)[])
          if (key !== "id" && comparable(a[key]) !== comparable(b[key]))
            Object.assign(merged, { [key]: b[key] });
        return merged;
      });
    for (const c of updated)
      if (!previous.some((p) => p.id === c.id) && !result.bonuses.some((p) => p.id === c.id))
        result.bonuses.push(c);
  }
  if (next.defaults) {
    result.defaults = { ...(draft.defaults ?? next.defaults) };
    for (const key of Object.keys(next.defaults) as (keyof typeof next.defaults)[])
      if (comparable(old.defaults?.[key]) !== comparable(next.defaults[key]))
        Object.assign(result.defaults, { [key]: next.defaults[key] });
  }
  return result;
}

function offerFields(offer: Offer): LegacyFields {
  const values = {
    employer: offer.employer,
    city: offer.city,
    state: offer.state,
    customStateRate: offer.customStateRate,
    salary: offer.salary,
    payPeriods: offer.payPeriods,
    match: offer.retirement.match,
    defaultEmployeePct: offer.retirement.defaultEmployeePct,
    vesting: offer.retirement.vesting,
    rothAvailable: offer.retirement.rothAvailable,
    healthPlans: offer.healthPlans,
    defaultPlanId: offer.defaultPlanId,
    lifeBasicMultiple: offer.life.basicMultiple,
    lifeSupplementalMaxMultiple: offer.life.supplementalMaxMultiple,
  };
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      value === undefined
        ? { source: "missing", value: null, note: "" }
        : { source: "letter", value },
    ]),
  ) as LegacyFields;
}

/** Keep the original source value/evidence and record manual calculator corrections separately. */
export function confirmReview(review: ExtractionReview, offer: Offer): ExtractionReview {
  const terms = review.terms.map((t) => {
    const copy = { ...t };
    delete copy.retirementModeled;
    delete copy.bonusModeled;
    delete copy.defaultModeled;
    return copy;
  });
  const projected = fieldsFromReview(review);
  const manual = reviewFromLegacy(offerFields(offer), review.coverage, review.legacy);
  for (const term of manual.terms) {
    if (
      offer.retirement.contributions &&
      ((term.category === "retirement_match" && term.field === "match") ||
        (term.category === "vesting" && term.field === "vesting"))
    )
      continue;
    const matching = terms.filter(
      (t) =>
        t.category === term.category &&
        t.field === term.field &&
        (term.category !== "medical" || normalizeName(t.benefit) === normalizeName(term.benefit)),
    );
    const targets = matching.filter((t) => t.selection === "use");
    const target = targets[0] ?? (matching.length === 1 ? matching[0] : undefined);
    const val = effectiveValue(term);
    // An annual calculator premium is not a correction to its quoted per-paycheck source.
    if (term.category === "medical" && term.field === "premium" && target) {
      const plan = offer.healthPlans.find(
        (p) => normalizeName(p.name) === normalizeName(term.benefit),
      );
      const baseline =
        projected.healthPlans.source === "letter" && Array.isArray(projected.healthPlans.value)
          ? (projected.healthPlans.value as Offer["healthPlans"]).find(
              (p) => normalizeName(p.name) === normalizeName(term.benefit),
            )
          : undefined;
      const multiplier =
        target.context.frequency === "year"
          ? 1
          : target.context.frequency === "month"
            ? 12
            : target.context.frequency === "paycheck"
              ? offer.payPeriods
              : null;
      const quote = effectiveValue(target);
      if (
        (baseline && plan?.premium === baseline.premium) ||
        (multiplier && typeof quote === "number" && plan?.premium === quote * multiplier)
      )
        continue;
    }
    if (target && JSON.stringify(effectiveValue(target)) === JSON.stringify(val)) continue;
    if (target && !(term.category === "medical" && term.field === "premium")) {
      target.editedValue = val as TermValue;
      target.resolved = true;
    } else {
      terms.push({
        ...term,
        id: `manual-${terms.length + 1}`,
        editedValue: val,
        resolved: true,
        selection: "use",
        label: term.field,
      });
      // The manual annual premium supersedes rate alternatives, which remain inspectable.
      if (term.category === "medical" && term.field === "premium")
        for (const t of matching) delete t.selection;
    }
  }
  const names = new Set(offer.healthPlans.map((p) => normalizeName(p.name)));
  for (const t of terms)
    if (t.category === "medical" && !names.has(normalizeName(t.benefit))) t.selection = "exclude";
  if (offer.retirement.contributions)
    for (const t of terms) {
      delete t.retirementModeled;
      const components = offer.retirement.contributions.filter((c) =>
        c.sourceTermIds.includes(t.id),
      );
      if (!components.length || t.selection === "exclude") continue;
      const values = components.map((c) => modeledRetirementValue(t, c));
      if (
        values.some((v) => v === undefined) ||
        new Set(values.map((v) => JSON.stringify(v))).size !== 1
      )
        continue;
      if (
        components.every(
          (c) =>
            c.eligibility !== "unknown" &&
            (c.basis === "salary" || c.eligibleCompensation !== null),
        )
      )
        t.retirementModeled = true;
      if (JSON.stringify(effectiveValue(t)) !== JSON.stringify(values[0])) {
        t.editedValue = values[0]!;
        t.resolved = true;
      }
    }
  for (const t of terms) {
    if (t.selection === "exclude") continue;
    const b = offer.bonuses?.find((b) => b.sourceTermIds.includes(t.id));
    if (b) {
      const value =
        t.field === "amount"
          ? b.amount
          : t.field === "guarantee"
            ? b.certainty === "unknown"
              ? undefined
              : b.certainty === "guaranteed"
            : t.field === "paymentTiming"
              ? b.paymentTiming
              : /repay|clawback/i.test(t.field)
                ? b.repayment
                : t.field === "eligibility"
                  ? effectiveValue(t)
                  : undefined;
      if (value !== undefined) {
        t.bonusModeled = true;
        if (JSON.stringify(effectiveValue(t)) !== JSON.stringify(value)) {
          t.editedValue = value;
          t.resolved = true;
        }
      }
    }
    const d = offer.defaults;
    if (!d?.sourceTermIds.includes(t.id)) continue;
    const modeled =
      (t.category === "enrollment" &&
        ((t.field === "defaultPlanId" && d.medical !== "unknown") ||
          (t.field === "defaultEmployeePct" && d.retirementEnrollment !== "unknown") ||
          (t.field === "delay" && !!d.retirementDelay) ||
          (t.field === "coverageStart" && !!d.coverageDelay))) ||
      (t.category === "hsa" && t.field === "electionRequired" && d.hsaElectionRequired !== null);
    if (modeled) {
      t.defaultModeled = true;
      const value =
        t.field === "electionRequired"
          ? d.hsaElectionRequired
          : t.field === "delay"
            ? d.retirementDelay
            : t.field === "coverageStart"
              ? d.coverageDelay
              : t.field === "defaultEmployeePct" && d.retirementEnrollment === "none"
                ? 0
                : t.field === "defaultPlanId" && d.medical === "waived"
                  ? "Waived"
                  : undefined;
      if (value !== undefined && JSON.stringify(effectiveValue(t)) !== JSON.stringify(value)) {
        t.editedValue = value;
        t.resolved = true;
      }
    }
  }
  return { ...review, terms, confirmed: !needsPlanIdentityReview(review) };
}
