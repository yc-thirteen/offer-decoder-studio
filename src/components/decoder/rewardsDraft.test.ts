import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/bonus-defaults-expected.json";
import { completeExampleReview } from "@/data/completeReviewExample";
import { fieldsFromReview } from "../../../supabase/functions/_shared/reviewProjection";
import { reviewLimitations } from "../../../supabase/functions/_shared/extractionReview";
import { validateExtractResult } from "@/lib/ai/validate";
import { draftFromOffer, validateDraft } from "./offerDraft";
import { draftFromLetter } from "./letterDraft";
import { applyReviewToDraft, confirmReview } from "./reviewDraft";
import { rewardsFromReview } from "./rewardsDraft";
import type { Offer } from "@/lib/engine";
describe("bonus and default review drafts", () => {
  it("requires confirmation when the no-action medical tier differs from household coverage", () => {
    const review = completeExampleReview();
    review.coverage = "family";
    const medicalDefault = review.terms.find((t) => t.field === "defaultPlanId")!;
    medicalDefault.context.coverage = "self";
    expect(rewardsFromReview(review).defaults?.medical).toBe("unknown");
  });
  for (const c of oracle.cases)
    it(`round-trips ${c.id}`, () =>
      expect(validateDraft(draftFromOffer(c.offer as Offer)).offer).toEqual(c.offer));
  it("keeps source awards, default delays and account-election requirements distinct", () => {
    const d = rewardsFromReview(completeExampleReview());
    expect(d.bonuses).toHaveLength(3);
    expect(d.bonuses!.filter((b) => b.kind === "recurring").map((b) => b.award)).toEqual([
      "2027",
      "2028",
    ]);
    expect(d.bonuses![0]!.eligibility).toBe("unknown");
    expect(d.defaults).toMatchObject({
      medical: "plan",
      hsaElectionRequired: true,
      hsaActive: false,
      retirementEnrollment: "automatic",
      retirementDelay: "45 days",
      dental: "waived",
      vision: "waived",
    });
  });
  it("preserves manual bonus retirement choices when a source amount changes", () => {
    const before = completeExampleReview(),
      fields = validateExtractResult({ fields: fieldsFromReview(before) })!.fields;
    const draft = draftFromLetter(fields, 0, before)!.draft;
    draft.bonuses![0]!.employeePct = "7";
    draft.bonuses![0]!.eligibility = "eligible";
    draft.defaults!.outsideAnnualCost = "1000";
    const after = structuredClone(before);
    after.terms.find((t) => t.category === "signing_bonus")!.editedValue = 9500;
    const next = applyReviewToDraft(before, after, draft, 0);
    expect(next.bonuses![0]).toMatchObject({
      amount: "9500",
      employeePct: "7",
      eligibility: "eligible",
    });
    expect(next.defaults!.outsideAnnualCost).toBe("1000");
  });
  it("binds confirmed fields without dropping unrelated excluded benefits", () => {
    const review = completeExampleReview(),
      fields = validateExtractResult({ fields: fieldsFromReview(review) })!.fields;
    const d = draftFromLetter(fields, 0, review)!.draft;
    d.plans[1]!.premium = "2860";
    d.retirementComponents!.find((c) => c.kind === "discretionary")!.rangeUnit = "percent";
    d.bonuses![0]!.amount = "9000";
    d.bonuses![0]!.certainty = "guaranteed";
    d.bonuses![0]!.eligibility = "eligible";
    const confirmed = confirmReview(review, validateDraft(d).offer!);
    expect(confirmed.terms.find((t) => t.category === "signing_bonus")!).toMatchObject({
      value: 7500,
      editedValue: 9000,
      bonusModeled: true,
    });
    expect(confirmed.terms.find((t) => t.field === "delay")!.defaultModeled).toBe(true);
    expect(reviewLimitations(confirmed).join(" ")).toMatch(
      /Stock purchase|HRA|2026 tax parameters/,
    );
  });
});
