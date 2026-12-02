import { describe, expect, it } from "vitest";
import { completeExampleReview } from "@/data/completeReviewExample";
import { validateExtractResult } from "@/lib/ai/validate";
import { fieldsFromReview } from "../../../supabase/functions/_shared/reviewProjection";
import { EXTRACT_FIELD_KEYS } from "@/lib/ai";
import { draftFromLetter } from "./letterDraft";
import { draftFromOffer, validateDraft } from "./offerDraft";
import { applyReviewToDraft } from "./reviewDraft";
import { SAMPLE_CASES } from "@/state/decoderState";

describe("local tax stays manual", () => {
  it("does not add local tax to extraction and retains manual rates across review corrections", () => {
    expect(EXTRACT_FIELD_KEYS).not.toContain("localTax");
    const before = completeExampleReview();
    const fields = validateExtractResult({ fields: fieldsFromReview(before) })!.fields;
    const original = draftFromLetter(fields, 0, before)!.draft;
    expect(original.localTaxPct).toBeUndefined();
    const corrected = structuredClone(before);
    corrected.terms.find((t) => t.field === "salary")!.value = 109000;
    const changed = applyReviewToDraft(
      before,
      corrected,
      { ...original, localTaxPct: "3.2", localTaxBasis: "state_taxable" },
      0,
    );
    expect(changed.localTaxPct).toBe("3.2");
    expect(changed.localTaxBasis).toBe("state_taxable");
    expect(changed.salary).toBe("109,000");
  });
  it("round-trips precise manual rates without rounding and rejects malformed input", () => {
    const offer = {
      ...SAMPLE_CASES[0]!.offers[0]!,
      localTax: { rate: 0.03735, basis: "gross" as const },
    };
    const d = draftFromOffer(offer);
    expect(d.localTaxPct).toBe("3.735");
    expect(validateDraft(d).offer?.localTax).toEqual(offer.localTax);
    for (const localTaxPct of ["-1", "16", "NaN", "Infinity", "abc"]) {
      expect(validateDraft({ ...d, localTaxPct }).errors).toHaveProperty("localTaxPct");
    }
  });
});
