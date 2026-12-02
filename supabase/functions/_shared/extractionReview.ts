/** Runtime-neutral extraction contract shared by the browser and Edge Function.
 * Source values stay separate from user resolutions and calculator projections. */
import { canonicalValue } from "./documentSections.ts";
export const BENEFIT_CATEGORIES = {
  employment: "Job and pay",
  medical: "Medical plans",
  retirement_fixed: "Fixed employer retirement contributions",
  retirement_match: "Retirement match",
  retirement_discretionary: "Discretionary retirement contributions",
  signing_bonus: "Signing and other one-time bonuses",
  recurring_bonus: "Recurring and target bonuses",
  espp: "Employee stock purchase plan",
  hsa: "HSA funding and conditions",
  hra: "HRA funding and conditions",
  vesting: "Vesting and prior service",
  enrollment: "Enrollment, defaults, and timing",
  life: "Life insurance",
  dental: "Dental coverage",
  vision: "Vision coverage",
  disability: "Disability coverage",
  leave: "Leave and paid time off",
  other: "Other benefits",
} as const;
export type BenefitCategory = keyof typeof BENEFIT_CATEGORIES;
export const CATEGORY_KEYS = Object.keys(BENEFIT_CATEGORIES) as BenefitCategory[];
export type DocumentId = "offerLetter" | "benefitsGuide";
export interface SourcePage {
  page: number;
  start: number;
  end: number;
}
export interface ReviewDocument {
  id: DocumentId;
  text: string;
  pages?: SourcePage[];
}
export type TermValue =
  | string
  | number
  | boolean
  | null
  | { min: number; max: number }
  | { rate: number; upToPct: number }[]
  | { type: "immediate" }
  | { type: "cliff"; years: number }
  | { type: "graded"; schedule: { year: number; pct: number }[] };
export type TermStatus = "found" | "none" | "not_found" | "conflict";
export type CoverageScope = "self" | "self_spouse" | "self_children" | "family" | "unspecified";
export interface TermContext {
  coverage: CoverageScope;
  network: "in" | "out" | "unspecified" | "not_applicable";
  year: number | null;
  condition: string;
  basis: string;
  frequency: "year" | "month" | "paycheck" | "once" | "unspecified";
  share: "employee" | "plan" | "not_applicable";
}
export const EMPTY_CONTEXT: TermContext = {
  coverage: "unspecified",
  network: "not_applicable",
  year: null,
  condition: "",
  basis: "",
  frequency: "unspecified",
  share: "not_applicable",
};
export interface Evidence {
  document: DocumentId;
  page: number | null;
  quote: string;
}
export interface SourceTerm {
  category: BenefitCategory;
  benefit: string;
  field: string;
  label: string;
  status: TermStatus;
  value: TermValue;
  unit:
    | "text"
    | "dollars"
    | "percent"
    | "fraction"
    | "boolean"
    | "count"
    | "date"
    | "tiers"
    | "vesting"
    | "range";
  context: TermContext;
  evidence: Evidence[];
}
export interface ReviewTerm extends SourceTerm {
  id: string;
  alternatives?: TermValue[];
  editedValue?: TermValue;
  resolved?: boolean;
  selection?: "use" | "exclude";
  note?: string;
  originalContext?: TermContext;
  /** Local confirmation binding; source validation never accepts this from a model. */
  retirementModeled?: boolean;
  bonusModeled?: boolean;
  defaultModeled?: boolean;
}
export interface ExtractionReview {
  version: 1;
  coverage: "self" | "family";
  terms: ReviewTerm[];
  confirmed: boolean;
  legacy: boolean;
  /** Server fallback preserves facts; only explicit local review may confirm plan identities. */
  medicalPlanIdentity?: { names: string[]; confirmed: boolean };
}
export function needsPlanIdentityReview(review?: ExtractionReview | null): boolean {
  return !!review?.medicalPlanIdentity && !review.medicalPlanIdentity.confirmed;
}
export interface ReviewSection {
  checkedCategories: BenefitCategory[];
  terms: SourceTerm[];
}

const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const str = { type: "string" };
const num = { type: "number" };
const enumeration = (values: readonly string[]) => ({ type: "string", enum: values });
const valueSchema = {
  anyOf: [
    str,
    num,
    { type: "boolean" },
    { type: "null" },
    object({ min: num, max: num }),
    { type: "array", items: object({ rate: num, upToPct: num }) },
    object({ type: { const: "immediate", type: "string" } }),
    object({ type: { const: "cliff", type: "string" }, years: num }),
    object({
      type: { const: "graded", type: "string" },
      schedule: {
        type: "array",
        items: object({ year: num, pct: num }),
      },
    }),
  ],
};
export const REVIEW_SECTION_SCHEMA = object({
  checkedCategories: { type: "array", items: enumeration(CATEGORY_KEYS) },
  terms: {
    type: "array",
    items: object({
      category: enumeration(CATEGORY_KEYS),
      benefit: str,
      field: str,
      label: str,
      status: enumeration(["found", "none", "not_found", "conflict"]),
      value: valueSchema,
      unit: enumeration([
        "text",
        "dollars",
        "percent",
        "fraction",
        "boolean",
        "count",
        "date",
        "tiers",
        "vesting",
        "range",
      ]),
      context: object({
        coverage: enumeration(["self", "self_spouse", "self_children", "family", "unspecified"]),
        network: enumeration(["in", "out", "unspecified", "not_applicable"]),
        year: { anyOf: [{ type: "integer", minimum: 1900, maximum: 2200 }, { type: "null" }] },
        condition: str,
        basis: str,
        frequency: enumeration(["year", "month", "paycheck", "once", "unspecified"]),
        share: enumeration(["employee", "plan", "not_applicable"]),
      }),
      evidence: {
        type: "array",
        items: object({
          document: enumeration(["offerLetter", "benefitsGuide"]),
          page: { anyOf: [{ type: "integer", minimum: 1 }, { type: "null" }] },
          quote: str,
        }),
      },
    }),
  },
});

type Rec = Record<string, unknown>;
const record = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const normalizeText = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim();
export const normalizeName = (text: string) =>
  normalizeText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/high deductible health plan/g, "hdhp")
    .replace(/preferred provider organization/g, "ppo")
    .replace(/\bwith\b|\bw\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function isTermValue(v: unknown): v is TermValue {
  if (v === null || typeof v === "boolean") return true;
  if (typeof v === "string") return v.length <= 4000;
  if (finite(v)) return true;
  if (Array.isArray(v))
    return (
      v.length <= 20 &&
      v.every(
        (t) =>
          record(t) &&
          finite(t["rate"]) &&
          t["rate"] >= 0 &&
          t["rate"] <= 5 &&
          finite(t["upToPct"]) &&
          t["upToPct"] > 0 &&
          t["upToPct"] <= 100,
      )
    );
  if (!record(v)) return false;
  if (finite(v["min"]) && finite(v["max"])) return v["min"] >= 0 && v["max"] >= v["min"];
  if (v["type"] === "immediate") return true;
  if (v["type"] === "cliff") return finite(v["years"]) && v["years"] >= 0 && v["years"] <= 100;
  return (
    v["type"] === "graded" &&
    Array.isArray(v["schedule"]) &&
    v["schedule"].length > 0 &&
    v["schedule"].length <= 100 &&
    v["schedule"].every(
      (s) =>
        record(s) &&
        finite(s["year"]) &&
        s["year"] >= 0 &&
        finite(s["pct"]) &&
        s["pct"] >= 0 &&
        s["pct"] <= 100,
    )
  );
}

function readSourceTerm(raw: unknown): SourceTerm | null {
  if (
    !record(raw) ||
    !CATEGORY_KEYS.includes(raw["category"] as BenefitCategory) ||
    typeof raw["benefit"] !== "string" ||
    !raw["benefit"].trim() ||
    raw["benefit"].length > 200 ||
    typeof raw["field"] !== "string" ||
    !/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(raw["field"]) ||
    typeof raw["label"] !== "string" ||
    raw["label"].length > 300 ||
    !["found", "none", "not_found", "conflict"].includes(String(raw["status"])) ||
    !isTermValue(raw["value"]) ||
    !Array.isArray(raw["evidence"]) ||
    raw["evidence"].length > 1024 ||
    ![
      "text",
      "dollars",
      "percent",
      "fraction",
      "boolean",
      "count",
      "date",
      "tiers",
      "vesting",
      "range",
    ].includes(String(raw["unit"])) ||
    !record(raw["context"])
  )
    return null;
  const c = raw["context"];
  if (
    !["self", "self_spouse", "self_children", "family", "unspecified"].includes(
      String(c["coverage"]),
    ) ||
    !["in", "out", "unspecified", "not_applicable"].includes(String(c["network"])) ||
    !(
      c["year"] === null ||
      (Number.isInteger(c["year"]) && Number(c["year"]) >= 1900 && Number(c["year"]) <= 2200)
    ) ||
    !["year", "month", "paycheck", "once", "unspecified"].includes(String(c["frequency"])) ||
    !["employee", "plan", "not_applicable"].includes(String(c["share"])) ||
    typeof c["condition"] !== "string" ||
    c["condition"].length > 2000 ||
    typeof c["basis"] !== "string" ||
    c["basis"].length > 500
  )
    return null;
  if (
    !raw["evidence"].every(
      (e) =>
        record(e) &&
        ["offerLetter", "benefitsGuide"].includes(String(e["document"])) &&
        (e["page"] === null || (Number.isInteger(e["page"]) && Number(e["page"]) > 0)) &&
        typeof e["quote"] === "string" &&
        e["quote"].trim().length > 0 &&
        e["quote"].length <= 4000,
    )
  )
    return null;
  return structuredClone({
    category: raw["category"],
    benefit: raw["benefit"],
    field: raw["field"],
    label: raw["label"],
    status: raw["status"],
    value: raw["value"],
    unit: raw["unit"],
    context: raw["context"],
    evidence: raw["evidence"],
  }) as unknown as SourceTerm;
}

/** Validate the whole envelope; never silently lose malformed benefit entries. */
export function readReviewSection(raw: unknown): ReviewSection | null {
  if (
    !record(raw) ||
    !Array.isArray(raw["checkedCategories"]) ||
    !Array.isArray(raw["terms"]) ||
    raw["terms"].length > 800
  )
    return null;
  const checked = raw["checkedCategories"];
  if (!CATEGORY_KEYS.every((k) => checked.includes(k))) return null;
  const terms = raw["terms"].map(readSourceTerm);
  return terms.some((t) => t === null)
    ? null
    : { checkedCategories: [...CATEGORY_KEYS], terms: terms as SourceTerm[] };
}

/** A valid quotation proves provenance, not semantic correctness; confirmation is still required. */
export function verifyEvidence(term: SourceTerm, documents: readonly ReviewDocument[]): SourceTerm {
  const evidence = term.evidence.filter((e) => {
    const doc = documents.find((d) => d.id === e.document);
    if (!doc) return false;
    const page = e.page === null ? null : doc.pages?.find((p) => p.page === e.page);
    if (e.page !== null && !page) return false;
    const text = page ? doc.text.slice(page.start, page.end) : doc.text;
    return normalizeText(text).includes(normalizeText(e.quote));
  });
  if ((term.status === "found" || term.status === "none") && evidence.length === 0)
    return { ...term, status: "not_found", value: null, evidence: [] };
  return { ...term, evidence };
}

export function effectiveValue(term: ReviewTerm): TermValue {
  return Object.hasOwn(term, "editedValue") ? term.editedValue! : term.value;
}
export function usableTerm(term: ReviewTerm): boolean {
  return (
    term.selection !== "exclude" &&
    !(Object.hasOwn(term, "editedValue") && term.editedValue === null) &&
    (term.resolved === true || term.status === "found" || term.status === "none")
  );
}

function normalizedTerm(term: SourceTerm): SourceTerm {
  if (term.field !== "coinsurance" || typeof term.value !== "number") return term;
  const rate = term.unit === "percent" ? term.value / 100 : term.value;
  if (term.unit !== "percent" && term.unit !== "fraction") return term;
  return {
    ...term,
    value: Math.round((term.context.share === "plan" ? 1 - rate : rate) * 1e9) / 1e9,
    unit: "fraction",
    context: { ...term.context, share: "employee" },
  };
}

export function mergeReviewSections(
  sections: readonly ReviewSection[],
  coverage: "self" | "family",
  documents?: readonly ReviewDocument[],
): ExtractionReview {
  const groups = new Map<string, ReviewTerm>();
  for (const section of sections)
    for (const source of section.terms) {
      const term = normalizedTerm(documents ? verifyEvidence(source, documents) : source);
      const c = term.context;
      const key = [
        term.category,
        normalizeName(term.benefit),
        term.field,
        c.coverage,
        c.network,
        c.year,
        normalizeText(c.condition).toLowerCase(),
        normalizeText(c.basis).toLowerCase(),
        c.frequency,
        c.share,
      ].join("|");
      const old = groups.get(key);
      if (!old) {
        groups.set(key, { ...term, id: `term-${groups.size + 1}` });
        continue;
      }
      if (term.status === "not_found") continue;
      if (old.status === "not_found") {
        groups.set(key, { ...term, id: old.id });
        continue;
      }
      const evidence = [...old.evidence];
      for (const e of term.evidence)
        if (!evidence.some((v) => JSON.stringify(v) === JSON.stringify(e))) evidence.push(e);
      if (canonicalValue(old.value) === canonicalValue(term.value) && old.status === term.status)
        old.evidence = evidence;
      else {
        const alternatives = [...(old.alternatives ?? [old.value]), term.value].filter(
          (v, i, all) => all.findIndex((x) => canonicalValue(x) === canonicalValue(v)) === i,
        );
        groups.set(key, { ...old, status: "conflict", value: null, alternatives, evidence });
      }
    }
  return { version: 1, coverage, terms: [...groups.values()], confirmed: false, legacy: false };
}

/** Also validates responses in the browser. Local resolution fields are never accepted from the model. */
export function validateReview(raw: unknown): ExtractionReview | null {
  if (
    !record(raw) ||
    raw["version"] !== 1 ||
    !["self", "family"].includes(String(raw["coverage"])) ||
    !Array.isArray(raw["terms"]) ||
    raw["terms"].length > 1600 ||
    typeof raw["legacy"] !== "boolean"
  )
    return null;
  const terms: ReviewTerm[] = [];
  const ids = new Set<string>();
  for (const r of raw["terms"]) {
    const t = readSourceTerm(r);
    if (!t || !record(r) || typeof r["id"] !== "string" || ids.has(r["id"])) return null;
    ids.add(r["id"]);
    const term: ReviewTerm = { ...t, id: r["id"] };
    if (Array.isArray(r["alternatives"]) && r["alternatives"].every(isTermValue))
      term.alternatives = r["alternatives"];
    terms.push(term);
  }
  const identity = raw["medicalPlanIdentity"];
  if (
    identity !== undefined &&
    (!record(identity) ||
      !Array.isArray(identity["names"]) ||
      !identity["names"].length ||
      identity["names"].length > 1600 ||
      !identity["names"].every(
        (name) =>
          typeof name === "string" &&
          terms.some((t) => t.category === "medical" && t.benefit === name),
      ))
  )
    return null;
  return {
    version: 1,
    coverage: raw["coverage"] as "self" | "family",
    terms,
    confirmed: false,
    legacy: raw["legacy"],
    ...(identity === undefined
      ? {}
      : {
          medicalPlanIdentity: {
            names: [...(identity as { names: string[] }).names],
            confirmed: false,
          },
        }),
  };
}

export function categoryStatus(review: ExtractionReview, category: BenefitCategory): string {
  if (category === "medical" && needsPlanIdentityReview(review)) return "Needs clarification";
  const terms = review.terms.filter((t) => t.category === category && t.selection !== "exclude");
  if (terms.some((t) => t.status === "conflict" && !t.resolved)) return "Needs clarification";
  if (
    terms.some(
      (t) =>
        usableTerm(t) &&
        (t.status !== "none" ||
          (Object.hasOwn(t, "editedValue") &&
            effectiveValue(t) !== false &&
            effectiveValue(t) !== 0 &&
            effectiveValue(t) !== null)),
    )
  )
    return "Found";
  if (terms.some((t) => t.status === "none")) return "Explicitly none";
  return review.legacy ? "Checklist unavailable" : "Not found";
}

export function displayTermValue(value: TermValue, unit: SourceTerm["unit"]): string {
  if (value === null) return "Not found";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number")
    return unit === "dollars"
      ? `$${value.toLocaleString("en-US")}`
      : unit === "percent"
        ? `${value}%`
        : unit === "fraction"
          ? `${Number((value * 100).toFixed(5))}%`
          : String(value);
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    return value.length
      ? value
          .map(
            (t, i) =>
              `${t.rate * 100}% of ${i === 0 ? "the first" : "the next"} ${t.upToPct - (value[i - 1]?.upToPct ?? 0)}%`,
          )
          .join(" + ")
      : "No match";
  if ("min" in value)
    return unit === "dollars"
      ? `$${value.min}–$${value.max}`
      : `${value.min}–${value.max}${unit === "percent" || unit === "range" ? "%" : ""}`;
  if (value.type === "immediate") return "Immediately vested";
  if (value.type === "cliff") return `Fully vested after ${value.years} years`;
  return value.schedule.map((s) => `${s.pct}% at year ${s.year}`).join(", ");
}

/** Features captured now but not valued by the current annual calculator. */
export function reviewLimitations(review: ExtractionReview): string[] {
  const notes = new Set<string>();
  if (needsPlanIdentityReview(review))
    notes.add(
      "Medical plan names still need manual review. Plan recommendations and offer comparisons are unavailable until the plan inventory is confirmed.",
    );
  if (review.legacy)
    notes.add(
      "The reader did not supply the expanded benefit checklist. Review additional benefits manually.",
    );
  const excluded = new Set<BenefitCategory>([
    "retirement_fixed",
    "retirement_discretionary",
    "signing_bonus",
    "recurring_bonus",
    "espp",
    "hra",
    "dental",
    "vision",
    "disability",
    "leave",
    "other",
  ]);
  for (const t of review.terms) {
    const value = effectiveValue(t);
    if (t.selection === "exclude") {
      notes.add(`${t.benefit}: excluded from this estimate.`);
      continue;
    }
    if (t.status === "conflict" && !t.resolved)
      notes.add(`${t.benefit}: ${t.label} needs clarification.`);
    if (
      usableTerm(t) &&
      t.status !== "none" &&
      value !== null &&
      value !== false &&
      value !== 0 &&
      excluded.has(t.category) &&
      !t.retirementModeled &&
      !t.bonusModeled
    )
      notes.add(
        `${BENEFIT_CATEGORIES[t.category]} are recorded but not included in this estimate.`,
      );
    if (
      usableTerm(t) &&
      (t.field === "additionalTerm" ||
        (t.category === "medical" &&
          ![
            "name",
            "hsaEligible",
            "premium",
            "deductible",
            "coinsurance",
            "oopMax",
            "employerHsa",
          ].includes(t.field)) ||
        (t.category === "life" &&
          !["lifeBasicMultiple", "lifeSupplementalMaxMultiple"].includes(t.field)))
    )
      notes.add(`${t.benefit}: additional terms are recorded but not valued in this estimate.`);
    if (
      usableTerm(t) &&
      t.category === "retirement_match" &&
      !t.retirementModeled &&
      (t.context.condition ||
        (t.context.basis &&
          !["salary", "base salary"].includes(normalizeText(t.context.basis).toLowerCase())))
    )
      notes.add(
        "Retirement matching uses base salary in this estimate; verify the source compensation basis and eligibility conditions.",
      );
    if (
      usableTerm(t) &&
      t.category === "retirement_match" &&
      !t.retirementModeled &&
      !["match", "rothAvailable"].includes(t.field)
    )
      notes.add(
        `${t.benefit}: additional retirement rules are recorded but not included in this estimate.`,
      );
    if (
      usableTerm(t) &&
      !t.defaultModeled &&
      (t.category === "enrollment" ||
        (t.category === "vesting" && !t.retirementModeled) ||
        t.category === "hsa") &&
      (t.context.condition ||
        [
          "delay",
          "startDate",
          "rehire",
          "eligibility",
          "electionRequired",
          "coverageStart",
        ].includes(t.field))
    )
      notes.add(
        "Timing, eligibility, and prior-service conditions are recorded; the calculator still assumes a full year and its existing defaults.",
      );
    if (
      t.category === "enrollment" &&
      t.field === "defaultPlanId" &&
      !["unspecified", review.coverage].includes(t.context.coverage)
    )
      notes.add(
        "The documented default coverage differs from your selected coverage tier; that default coverage change is not included in the estimate.",
      );
  }
  if (
    review.terms.some(
      (t) =>
        t.retirementModeled &&
        t.category === "retirement_match" &&
        t.context.frequency === "paycheck",
    )
  )
    notes.add(
      "Per-paycheck matching is illustrated using level annual contributions. Payroll timing and plan true-up rules are not modeled.",
    );
  const start = review.terms.find(
    (t) => t.category === "employment" && t.field === "startDate" && usableTerm(t),
  );
  const match = start && String(effectiveValue(start)).match(/\b(20\d{2})\b/);
  const startYear = match ? Number(match[1]) : null;
  if (start)
    notes.add(
      "The source start date is retained for context. Totals illustrate a full year; waiting periods are shown separately.",
    );
  const guideYears = new Set(
    review.terms.flatMap((t) =>
      t.evidence.some((e) => e.document === "benefitsGuide")
        ? t.context.year
          ? [t.context.year]
          : t.field === "planYear" && typeof effectiveValue(t) === "number"
            ? [Number(effectiveValue(t))]
            : []
        : [],
    ),
  );
  if (startYear && [...guideYears].some((year) => year !== startYear))
    notes.add(
      `The benefits guide and ${startYear} start date cover different years. Confirm which terms apply.`,
    );
  if (startYear && startYear !== 2026)
    notes.add(
      `The calculator uses 2026 tax parameters; the ${startYear} start date does not change the supported tax parameters.`,
    );
  return [...notes];
}

export function reviewQuestions(review: ExtractionReview): string[] {
  const questions: string[] = [];
  if (needsPlanIdentityReview(review))
    questions.push(
      "Match the source medical plan names to the health plans below, remove duplicate entries, and check their costs. Then confirm the medical plan inventory before calculating.",
    );
  for (const name of new Set(
    review.terms.filter((t) => t.category === "medical").map((t) => t.benefit),
  )) {
    const rates = review.terms.filter(
      (t) =>
        t.category === "medical" &&
        t.benefit === name &&
        t.field === "premium" &&
        t.selection !== "exclude",
    );
    if (
      rates.length &&
      !rates.some((t) => t.selection === "use") &&
      (rates.some((t) => t.context.condition) ||
        rates.some((t) => !["self", "family", "unspecified"].includes(t.context.coverage)))
    )
      questions.push(
        `${name}: select the premium for your coverage and incentive status, or enter a confirmed annual amount below.`,
      );
  }
  if (review.terms.some((t) => t.category === "vesting" && t.field === "rehire"))
    questions.push(
      "Confirm which prior-service provisions apply and your prior vested percentage. Unstated service history is not assumed to be zero.",
    );
  if (
    review.terms.some(
      (t) =>
        t.category === "employment" &&
        t.field === "startDate" &&
        typeof effectiveValue(t) === "string" &&
        !/\b\d{4}-\d{2}-\d{2}\b/.test(String(effectiveValue(t))),
    )
  )
    questions.push(
      "Confirm the exact start date when available. The extracted wording retains its original date precision.",
    );
  for (const t of review.terms)
    if (t.status === "conflict" && !t.resolved && t.selection !== "exclude")
      questions.push(
        `${t.benefit}: resolve the conflicting ${t.label.toLowerCase()} or enter the applicable calculator value.`,
      );
  return [...new Set(questions)];
}
