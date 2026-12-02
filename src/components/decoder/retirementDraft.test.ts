import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/retirement-expected.json";
import { completeExampleReview } from "@/data/completeReviewExample";
import { fieldsFromReview } from "../../../supabase/functions/_shared/reviewProjection";
import { reviewLimitations } from "../../../supabase/functions/_shared/extractionReview";
import { validateExtractResult } from "@/lib/ai/validate";
import { draftFromOffer, validateDraft } from "./offerDraft";
import { draftFromLetter } from "./letterDraft";
import { applyReviewToDraft, confirmReview } from "./reviewDraft";
import { blankContribution, retirementDraftFromReview } from "./retirementDraft";
import type { Offer } from "@/lib/engine";

describe("retirement drafts and evidence bindings", () => {
  for (const c of oracle.cases)
    it(`round-trips ${c.id}`, () => {
      const offer = c.offer as Offer;
      expect(validateDraft(draftFromOffer(offer)).offer?.retirement.contributions).toEqual(
        offer.retirement.contributions,
      );
    });
  it("maps fixed, matching, discretionary, and shared vesting without treating ESPP as retirement", () => {
    const components = retirementDraftFromReview(completeExampleReview())!;
    expect(components.map((c) => c.kind)).toEqual(["fixed", "match", "discretionary"]);
    expect(components[0]).toMatchObject({
      ratePct: "3.5",
      additionalRatePct: "2",
      threshold: "social_security",
      eligibility: "unknown",
      basis: "eligible",
      eligibleCompensation: "",
      historyMode: "unknown",
    });
    expect(components[1]!.tiers[0]).toMatchObject({ ratePct: "50", upToPct: "6" });
    expect(components.every((c) => c.vestingType === "graded")).toBe(true);
    expect(components.some((c) => /stock|espp/i.test(c.name))).toBe(false);
  });
  it("keeps unsupported notices and removes only actually bound retirement exclusions", () => {
    const review = completeExampleReview(),
      response = validateExtractResult({ fields: fieldsFromReview(review) })!;
    const d = draftFromLetter(response.fields, 0, review)!.draft;
    d.plans[1]!.premium = "2860";
    for (const c of d.retirementComponents!) {
      c.eligibility = "eligible";
      c.eligibleCompensation = "108000";
      c.historyMode = "new";
      if (c.kind === "discretionary") c.rangeUnit = "percent";
    }
    const offer = validateDraft(d).offer!;
    const confirmed = confirmReview(review, offer);
    expect(confirmed.terms.find((t) => t.category === "retirement_fixed")!.retirementModeled).toBe(
      true,
    );
    const notes = reviewLimitations(confirmed).join(" ");
    expect(notes).not.toMatch(
      /Fixed employer retirement contributions are recorded|Discretionary retirement contributions are recorded/,
    );
    expect(notes).toMatch(/2026 tax parameters/);
    expect(notes).toMatch(/Per-paycheck matching/);
    expect(notes).toMatch(/Timing, eligibility, and prior-service/);
    const unresolved = structuredClone(offer);
    unresolved.retirement.contributions![0]!.eligibility = "unknown";
    unresolved.retirement.rothAvailable = false;
    const fixed = unresolved.retirement.contributions![0]!;
    if (fixed.kind === "fixed") fixed.ratePct = 5;
    const corrected = confirmReview(confirmed, unresolved);
    expect(corrected.terms.find((t) => t.field === "rothAvailable")!.editedValue).toBe(false);
    expect(
      corrected.terms.find((t) => t.category === "retirement_fixed" && t.field === "rate")!
        .editedValue,
    ).toBe(5);
    expect(
      confirmReview(confirmed, unresolved).terms.find((t) => t.category === "retirement_fixed")!
        .retirementModeled,
    ).toBeUndefined();
  });
  it("preserves manual retirement history when an unrelated source term changes", () => {
    const before = completeExampleReview(),
      response = validateExtractResult({ fields: fieldsFromReview(before) })!;
    const draft = draftFromLetter(response.fields, 0, before)!.draft;
    draft.retirementComponents![0]!.historyMode = "rehire";
    draft.retirementComponents![0]!.priorVestedPct = "40";
    const after = structuredClone(before);
    after.terms.find((t) => t.field === "salary")!.editedValue = 125000;
    const updated = applyReviewToDraft(before, after, draft, 0);
    expect(updated.retirementComponents![0]).toMatchObject({
      historyMode: "rehire",
      priorVestedPct: "40",
    });
    expect(updated.salary).toBe("125,000");
  });
  it("does not spread a schedule named for one account to all employer funding", () => {
    const review = completeExampleReview();
    review.terms.find((t) => t.field === "vesting")!.benefit = "Retirement plan";
    const components = retirementDraftFromReview(review)!;
    expect(components.map((c) => c.vestingType)).toEqual(["", "graded", ""]);
  });
  it("normalizes fraction rates without confusing them with percentage points", () => {
    const review = completeExampleReview();
    const rate = review.terms.find((t) => t.category === "retirement_fixed" && t.field === "rate")!;
    rate.value = 0.035;
    rate.unit = "fraction";
    expect(retirementDraftFromReview(review)![0]!.ratePct).toBe("3.5");
  });
  it("rejects empty numeric entries and decreasing schedules rather than making them zero", () => {
    const draft = draftFromOffer(oracle.cases[0]!.offer as Offer);
    draft.retirementComponents![0]!.ratePct = "";
    draft.retirementComponents![0]!.steps[1]!.pct = "10";
    expect(validateDraft(draft).offer).toBeNull();
    expect(Object.keys(validateDraft(draft).errors).some((k) => k.endsWith("ratePct"))).toBe(true);
    const blank = blankContribution();
    expect(blank.historyMode).toBe("unknown");
    expect(blank.eligibility).toBe("unknown");
  });
});
