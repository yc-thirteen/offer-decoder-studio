/** Shared document envelope. The HTTP contract stays { text: string }; older
 * callers can still send plain letter text. */
export const MAX_LETTER_CHARS = 400_000;
export const DOCUMENT_KIND = "offer-decoder-documents-v1";
import type { DocumentId, SourcePage } from "./extractionReview.ts";

export interface OfferDocuments {
  kind: typeof DOCUMENT_KIND;
  coverage: "self" | "family";
  offerLetter: string;
  benefitsGuide: string;
  /** Additive negotiation: older deployed readers continue accepting {text}. */
  reviewVersion?: 1;
  /** Only clients with the separate inventory-confirmation gate may receive provisional identities. */
  allowPlanIdentityReview?: true;
  sourcePages?: Partial<Record<DocumentId, SourcePage[]>>;
}

export const DOCUMENT_ERRORS = {
  empty: "Add an offer letter or benefits guide, or fill in the offer by hand.",
  long: "These documents exceed the 400,000-character upload limit. Include the offer and the benefits sections that apply to you.",
} as const;

export function buildOfferDocumentText(input: Omit<OfferDocuments, "kind">): string {
  const offerLetter = input.offerLetter.trim();
  const benefitsGuide = input.benefitsGuide.trim();
  if (!offerLetter && !benefitsGuide) throw new Error(DOCUMENT_ERRORS.empty);
  const text = JSON.stringify({
    kind: DOCUMENT_KIND,
    coverage: input.coverage,
    offerLetter,
    benefitsGuide,
    ...(input.reviewVersion === 1 ? { reviewVersion: 1 } : {}),
    ...(input.reviewVersion === 1 && input.allowPlanIdentityReview === true
      ? { allowPlanIdentityReview: true }
      : {}),
    ...(input.sourcePages
      ? {
          sourcePages: Object.fromEntries(
            (["offerLetter", "benefitsGuide"] as const).flatMap((id) => {
              const original = input[id];
              const shift = original.length - original.trimStart().length;
              const pages = validSourcePages(input.sourcePages?.[id], original);
              return pages
                ? [
                    [
                      id,
                      pages.map((p) => ({
                        page: p.page,
                        start: Math.min(original.trim().length, Math.max(0, p.start - shift)),
                        end: Math.min(original.trim().length, Math.max(0, p.end - shift)),
                      })),
                    ],
                  ]
                : [];
            }),
          ),
        }
      : {}),
  });
  if (text.length > MAX_LETTER_CHARS) throw new Error(DOCUMENT_ERRORS.long);
  return text;
}

export function readOfferDocuments(text: string): OfferDocuments | null {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null) return null;
    const v = value as Partial<Record<keyof OfferDocuments, unknown>>;
    if (
      v.kind !== DOCUMENT_KIND ||
      (v.coverage !== "self" && v.coverage !== "family") ||
      typeof v.offerLetter !== "string" ||
      typeof v.benefitsGuide !== "string"
    )
      return null;
    return {
      kind: DOCUMENT_KIND,
      coverage: v.coverage,
      offerLetter: v.offerLetter,
      benefitsGuide: v.benefitsGuide,
      ...(v.reviewVersion === 1 ? { reviewVersion: 1 as const } : {}),
      ...(v.reviewVersion === 1 && v.allowPlanIdentityReview === true
        ? { allowPlanIdentityReview: true as const }
        : {}),
      ...(typeof v.sourcePages === "object" && v.sourcePages !== null
        ? {
            sourcePages: Object.fromEntries(
              (["offerLetter", "benefitsGuide"] as const).flatMap((id) => {
                const pages = validSourcePages(
                  (v.sourcePages as Partial<Record<DocumentId, unknown>>)[id],
                  v[id] as string,
                );
                return pages ? [[id, pages]] : [];
              }),
            ),
          }
        : {}),
    };
  } catch {
    return null;
  }
}

/** Reject stale, overlapping, or fabricated page maps rather than attach false citations. */
export function validSourcePages(value: unknown, text: string): SourcePage[] | undefined {
  if (!Array.isArray(value) || value.length > 2000 || value.length === 0) return undefined;
  let lastEnd = 0;
  let lastPage = 0;
  const pages: SourcePage[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return undefined;
    const p = item as SourcePage;
    if (
      !Number.isInteger(p.page) ||
      p.page <= lastPage ||
      !Number.isInteger(p.start) ||
      !Number.isInteger(p.end) ||
      p.start < lastEnd ||
      p.end < p.start ||
      p.end > text.length ||
      text.slice(lastEnd, p.start).trim()
    )
      return undefined;
    pages.push({ page: p.page, start: p.start, end: p.end });
    lastEnd = p.end;
    lastPage = p.page;
  }
  return text.slice(lastEnd).trim() ? undefined : pages;
}
