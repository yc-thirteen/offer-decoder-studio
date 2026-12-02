import { describe, expect, it } from "vitest";
import {
  CATEGORY_KEYS,
  EMPTY_CONTEXT,
  categoryStatus,
  mergeReviewSections,
  readReviewSection,
  reviewLimitations,
  validateReview,
  verifyEvidence,
  type SourceTerm,
} from "../../supabase/functions/_shared/extractionReview";
import {
  fieldsFromReview,
  projectMedicalPlans,
} from "../../supabase/functions/_shared/reviewProjection";
import {
  COMPLETE_EXAMPLE_OFFER,
  COMPLETE_EXAMPLE_GUIDE,
  completeExampleReview,
} from "@/data/completeReviewExample";
import { draftFromLetter } from "@/components/decoder/letterDraft";
import { applyReviewToDraft, confirmReview } from "@/components/decoder/reviewDraft";
import { draftFromOffer, validateDraft } from "@/components/decoder/offerDraft";
import { validateExtractResult } from "./ai/validate";
import {
  decoderReducer,
  deriveView,
  initialDecoderState,
  SAMPLE_CASES,
} from "@/state/decoderState";
import { memoText } from "@/components/decoder/memoText";
import { summaryRequest } from "@/components/decoder/summaryText";

function term(patch: Partial<SourceTerm> = {}): SourceTerm {
  return {
    category: "medical",
    benefit: "Metro PPO",
    field: "deductible",
    label: "Deductible",
    status: "found",
    value: 900,
    unit: "dollars",
    context: { ...EMPTY_CONTEXT, coverage: "self", network: "in" },
    evidence: [],
    ...patch,
  };
}
const section = (...terms: SourceTerm[]) => ({ checkedCategories: [...CATEGORY_KEYS], terms });

describe("complete benefits review", () => {
  it("does not erase a manual medical election when identity confirmation is reset", () => {
    const offer = SAMPLE_CASES[0]!.offers[0]!;
    const review = mergeReviewSections(
      [
        section(
          ...offer.healthPlans.map((p) =>
            term({ benefit: p.name, field: "name", value: p.name, unit: "text" }),
          ),
          term({
            category: "enrollment",
            benefit: "Medical",
            field: "defaultPlanId",
            value: offer.healthPlans[0]!.name,
            unit: "text",
          }),
        ),
      ],
      "self",
    );
    const names = offer.healthPlans.map((p) => p.name);
    review.medicalPlanIdentity = { names, confirmed: true };
    const draft = draftFromOffer(offer);
    draft.defaultPlanId = offer.healthPlans[1]!.id;
    const next = applyReviewToDraft(
      review,
      { ...review, medicalPlanIdentity: { names, confirmed: false } },
      draft,
      0,
    );
    expect(next.defaultPlanId).toBe(draft.defaultPlanId);
    expect(next.plans).toEqual(draft.plans);
  });
  it("withholds every recommendation and comparison until a provisional medical inventory is explicitly confirmed", () => {
    const offer = SAMPLE_CASES[0]!.offers[0]!;
    const review = mergeReviewSections(
      [
        section(
          ...offer.healthPlans.map((p) =>
            term({ benefit: p.name, field: "name", value: p.name, unit: "text" }),
          ),
        ),
      ],
      "self",
    );
    review.medicalPlanIdentity = { names: offer.healthPlans.map((p) => p.name), confirmed: false };
    review.confirmed = true; // General confirmation alone cannot bypass the separate gate.
    expect(confirmReview(review, offer).confirmed).toBe(false);
    let state = decoderReducer(initialDecoderState(), { type: "setOffer", slot: 0, offer, review });
    for (const mode of ["default", "recommended", "custom"] as const) {
      state = decoderReducer(state, { type: "setElectionsMode", mode });
      const view = deriveView(state);
      expect(view.stubs[0].calc).toBeNull();
      expect(view.stubs[0].result).toBeNull();
      expect(view.activeWinnerSlot).toBeNull();
      expect(view.winners).toBeNull();
      expect(summaryRequest(view, mode)).toBeNull();
    }
    const checked = confirmReview(
      { ...review, medicalPlanIdentity: { ...review.medicalPlanIdentity, confirmed: true } },
      offer,
    );
    state = decoderReducer(state, { type: "setOffer", slot: 0, offer, review: checked });
    expect(deriveView(state).stubs[0].calc).not.toBeNull();
  });

  it("never trusts a server-supplied local confirmation and rejects malformed identity warnings", () => {
    const review = completeExampleReview();
    const names = [review.terms.find((t) => t.category === "medical")!.benefit];
    expect(
      validateReview({ ...review, medicalPlanIdentity: { names, confirmed: true } })!
        .medicalPlanIdentity?.confirmed,
    ).toBe(false);
    for (const value of [
      true,
      { names: [] },
      { names: ["invented plan"] },
      { names: "not an array" },
    ])
      expect(validateReview({ ...review, medicalPlanIdentity: value })).toBeNull();
  });
  it("keeps every plan, fixed/matching/variable contribution, ESPP, bonus year, and source condition distinct", () => {
    const review = completeExampleReview();
    expect(projectMedicalPlans(review, 26).map((p) => p.name)).toEqual([
      "Summit HDHP with HSA",
      "Valley PPO with HRA",
    ]);
    expect(
      review.terms.find((t) => t.category === "retirement_fixed" && t.field === "rate")?.value,
    ).toBe(3.5);
    expect(
      review.terms.find((t) => t.category === "retirement_fixed" && t.field === "additionalRate")
        ?.context.condition,
    ).toContain("Social Security");
    expect(review.terms.find((t) => t.category === "retirement_discretionary")?.value).toEqual({
      min: 0,
      max: 4,
    });
    expect(
      review.terms.find((t) => t.category === "retirement_match" && t.field === "match")?.value,
    ).toEqual([{ rate: 0.5, upToPct: 6 }]);
    expect(review.terms.find((t) => t.category === "espp")?.value).toEqual([
      { rate: 0.25, upToPct: 4 },
    ]);
    expect(
      review.terms.filter((t) => t.category === "recurring_bonus").map((t) => t.context.year),
    ).toEqual([2027, 2028]);
    expect(review.terms.find((t) => t.field === "startDate")?.value).toContain("day not stated");
    expect(categoryStatus(review, "other")).toBe("Not found");
    expect(reviewLimitations(review).join(" ")).toContain("different years");
    expect(reviewLimitations(review).join(" ")).toContain("2026 tax parameters");
    for (const t of review.terms) expect(t.status).toBe("found");
  });

  it("retains an incomplete PPO and asks for its applicable premium instead of dropping all plans", () => {
    const review = completeExampleReview();
    const fields = validateExtractResult({ fields: fieldsFromReview(review), review })!.fields;
    expect(fields.healthPlans.source).toBe("missing");
    const draft = draftFromLetter(fields, 0, review)!.draft;
    expect(draft.plans).toHaveLength(2);
    expect(draft.plans[0]).toMatchObject({ premium: "1,560", coinsurancePct: "20" });
    expect(draft.plans[1]).toMatchObject({
      premium: "",
      deductible: "600",
      oopMax: "3,200",
      hsaEligible: false,
    });
    const chosen = structuredClone(review);
    chosen.terms.find(
      (t) => t.category === "medical" && t.field === "premium" && t.value === 110,
    )!.selection = "use";
    const applied = applyReviewToDraft(review, chosen, { ...draft, salary: "109,000" }, 0);
    expect(applied.salary).toBe("109,000");
    expect(applied.tiers).toEqual(draft.tiers);
    expect(applied.plans[1]!.premium).toBe("2,860");
    const variable = applied.retirementComponents!.find((c) => c.kind === "discretionary")!;
    expect(validateDraft(applied).errors[`retirement.${variable.id}.rangeUnit`]).toMatch(
      /Confirm whether/,
    );
    variable.rangeUnit = "percent";
    const saved = validateDraft(applied);
    expect(saved.errors).toEqual({});
    const confirmed = confirmReview(chosen, saved.offer!);
    expect(confirmed.confirmed).toBe(true);
    expect(confirmed.terms.find((t) => t.field === "salary")).toMatchObject({
      value: 108000,
      editedValue: 109000,
    });
    expect(confirmed.terms.find((t) => t.field === "salary")!.evidence[0]!.quote).toContain(
      "$108,000",
    );
    expect(fieldsFromReview(confirmed).salary).toEqual({ source: "letter", value: 109000 });
    expect(projectMedicalPlans(confirmed, 26)[1]!.premium).toBe(2860);
    const reopened = draftFromLetter(
      validateExtractResult({ fields: fieldsFromReview(confirmed) })!.fields,
      0,
      confirmed,
    )!;
    expect(reopened.marks.fromLetter.has("salary")).toBe(false);
  });

  it("does not turn employee-only amounts into family premiums", () => {
    const plans = projectMedicalPlans(completeExampleReview("family"), 26);
    expect(plans).toHaveLength(2);
    expect(plans.every((p) => p.premium === undefined && p.deductible === undefined)).toBe(true);
  });

  it("makes partial comparisons explicit and prevents both default and custom winner summaries", () => {
    const offer = SAMPLE_CASES[0]!.offers[0]!;
    const review = { ...completeExampleReview(), confirmed: true };
    let state = decoderReducer(initialDecoderState(), { type: "setOffer", slot: 0, offer, review });
    for (const mode of ["default", "recommended", "custom"] as const) {
      state = decoderReducer(state, { type: "setElectionsMode", mode });
      const view = deriveView(state);
      expect(view.stubs[0].calc).not.toBeNull();
      expect(view.winners).toBeNull();
      expect(view.activeWinnerSlot).toBeNull();
      expect(memoText(view, mode)).toContain("partial");
      expect(summaryRequest(view, mode)).toBeNull();
    }
    state = decoderReducer(state, { type: "setOffer", slot: 0, offer: { ...offer }, review });
    expect(state.offerReviews[0]).toEqual(review);
    state = decoderReducer(state, { type: "clearOffers" });
    expect(state.offerReviews).toEqual([null, null]);
  });
});

describe("evidence and reconciliation across layouts", () => {
  it("merges partial fields and normalizes insurer-paid and employee-paid descriptions", () => {
    const employee = term({
      field: "coinsurance",
      value: 20,
      unit: "percent",
      context: { ...EMPTY_CONTEXT, share: "employee" },
    });
    const insurer = term({
      field: "coinsurance",
      value: 80,
      unit: "percent",
      context: { ...EMPTY_CONTEXT, share: "plan" },
    });
    const review = mergeReviewSections(
      [
        section(term(), employee),
        section(
          insurer,
          term({
            field: "premium",
            value: 90,
            context: { ...EMPTY_CONTEXT, coverage: "self", frequency: "month" },
          }),
        ),
      ],
      "self",
    );
    expect(review.terms.filter((t) => t.field === "coinsurance")).toHaveLength(1);
    expect(review.terms.find((t) => t.field === "coinsurance")).toMatchObject({
      status: "found",
      value: 0.2,
    });
    expect(projectMedicalPlans(review)[0]).toMatchObject({ deductible: 900, premium: 1080 });
  });

  it("retains conflicting candidates and explicit absence separately from missing", () => {
    const review = mergeReviewSections([section(term()), section(term({ value: 1000 }))], "self");
    expect(review.terms[0]).toMatchObject({ status: "conflict", alternatives: [900, 1000] });
    expect(projectMedicalPlans(review)[0]!.deductible).toBeUndefined();
    expect(categoryStatus(review, "medical")).toBe("Needs clarification");
    review.terms[0]!.editedValue = 1000;
    review.terms[0]!.resolved = true;
    expect(projectMedicalPlans(review)[0]!.deductible).toBe(1000);
    const none = mergeReviewSections(
      [section(term({ category: "espp", field: "availability", status: "none", value: false }))],
      "self",
    );
    expect(categoryStatus(none, "espp")).toBe("Explicitly none");
    expect(categoryStatus(none, "signing_bonus")).toBe("Not found");
  });

  it("rejects fabricated quotes and page claims, without erasing the discovered plan", () => {
    const text = "Metro PPO deductible is $900.";
    const documents = [
      { id: "benefitsGuide" as const, text, pages: [{ page: 4, start: 0, end: text.length }] },
    ];
    const valid = term({ evidence: [{ document: "benefitsGuide", page: 4, quote: text }] });
    expect(verifyEvidence(valid, documents).status).toBe("found");
    expect(
      verifyEvidence(
        { ...valid, evidence: [{ document: "benefitsGuide", page: 5, quote: text }] },
        documents,
      ).status,
    ).toBe("not_found");
    expect(
      verifyEvidence(
        {
          ...valid,
          evidence: [{ document: "benefitsGuide", page: 4, quote: "Invented $300 deductible" }],
        },
        documents,
      ).value,
    ).toBeNull();
  });

  it("requires the full checklist and rejects malformed benefit entries instead of dropping them", () => {
    expect(readReviewSection(section(term()))).not.toBeNull();
    expect(readReviewSection({ checkedCategories: ["medical"], terms: [term()] })).toBeNull();
    expect(readReviewSection(section(term(), { ...term(), value: Number.NaN }))).toBeNull();
    const review = completeExampleReview();
    expect(
      validateReview({
        ...review,
        confirmed: true,
        terms: review.terms.map((t) => ({ ...t, resolved: true, editedValue: 999 })),
      })!.terms.every((t) => t.resolved === undefined && t.editedValue === undefined),
    ).toBe(true);
    expect(validateReview({ ...review, terms: [...review.terms, review.terms[0]] })).toBeNull();
  });

  it("validates supported fields from the canonical review rather than contradictory response projections", () => {
    const review = completeExampleReview();
    const fields = fieldsFromReview(review);
    fields.salary = { source: "letter", value: 999999 };
    expect(validateExtractResult({ fields, review })!.fields.salary).toEqual({
      source: "letter",
      value: 108000,
    });
  });
});
