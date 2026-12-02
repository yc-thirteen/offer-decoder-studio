import {
  effectiveValue,
  normalizeName,
  usableTerm,
  type ExtractionReview,
  type ReviewTerm,
  type TermValue,
} from "./extractionReview.ts";
import { canonicalValue } from "./documentSections.ts";

export const LEGACY_FIELD_KEYS = [
  "employer",
  "city",
  "state",
  "customStateRate",
  "salary",
  "payPeriods",
  "match",
  "defaultEmployeePct",
  "vesting",
  "rothAvailable",
  "healthPlans",
  "defaultPlanId",
  "lifeBasicMultiple",
  "lifeSupplementalMaxMultiple",
] as const;
export type LegacyField =
  { source: "letter"; value: unknown } | { source: "missing"; value: null; note: string };
export type LegacyFields = Record<(typeof LEGACY_FIELD_KEYS)[number], LegacyField>;
export interface ProjectedPlan {
  id: string;
  name: string;
  hsaEligible?: boolean;
  premium?: number;
  deductible?: number;
  coinsurance?: number;
  oopMax?: number;
  employerHsa?: number;
}

export function uniqueTermValue(terms: readonly ReviewTerm[]): TermValue | undefined {
  const usable = terms.filter(usableTerm);
  if (terms.some((t) => t.status === "conflict" && !t.resolved && t.selection !== "exclude"))
    return undefined;
  const selected = usable.filter((t) => t.selection === "use");
  const candidates = selected.length ? selected : usable;
  const values = new Map(
    candidates.map((t) => [canonicalValue(effectiveValue(t)), effectiveValue(t)]),
  );
  return values.size === 1 ? [...values.values()][0] : undefined;
}

function rootTerms(review: ExtractionReview, field: string): ReviewTerm[] {
  const category =
    field === "match" || field === "rothAvailable"
      ? "retirement_match"
      : field === "vesting"
        ? "vesting"
        : field === "defaultEmployeePct" || field === "defaultPlanId"
          ? "enrollment"
          : field.startsWith("life")
            ? "life"
            : "employment";
  return review.terms.filter((t) => t.category === category && t.field === field);
}

export function planId(name: string): string {
  return `plan-${normalizeName(name).replace(/\s+/g, "-")}`;
}

export function projectMedicalPlans(
  review: ExtractionReview,
  payPeriods?: number,
): ProjectedPlan[] {
  const terms = review.terms.filter((t) => t.category === "medical" && t.field !== "availability");
  const names = new Map<string, string>();
  for (const t of terms)
    if (t.selection !== "exclude") names.set(normalizeName(t.benefit), t.benefit);
  return [...names].map(([key, name]) => {
    const all = terms.filter((t) => normalizeName(t.benefit) === key);
    const pick = (field: string): TermValue | undefined => {
      const matching = all.filter((t) => t.field === field && t.selection !== "exclude");
      const selected = matching.filter((t) => t.selection === "use");
      const scoped = selected.length
        ? selected
        : matching.filter(
            (t) =>
              (t.context.coverage === review.coverage || t.context.coverage === "unspecified") &&
              t.context.network !== "out" &&
              !t.context.condition,
          );
      if (field !== "premium") return uniqueTermValue(scoped);
      const annual = scoped.map((t) => {
        const value = effectiveValue(t);
        const multiplier =
          t.context.frequency === "year"
            ? 1
            : t.context.frequency === "month"
              ? 12
              : t.context.frequency === "paycheck"
                ? payPeriods
                : undefined;
        return typeof value === "number" && multiplier !== undefined
          ? {
              ...t,
              value: value * multiplier,
              ...(Object.hasOwn(t, "editedValue") ? { editedValue: value * multiplier } : {}),
            }
          : { ...t, status: "not_found" as const, value: null, resolved: false };
      });
      return uniqueTermValue(annual);
    };
    const plan: ProjectedPlan = { id: planId(name), name };
    const eligible = pick("hsaEligible");
    if (typeof eligible === "boolean") plan.hsaEligible = eligible;
    for (const field of [
      "premium",
      "deductible",
      "coinsurance",
      "oopMax",
      "employerHsa",
    ] as const) {
      const value = pick(field);
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        // Coinsurance is normalized in the server; user edits retain the displayed unit.
        plan[field] =
          field === "coinsurance" && all.some((t) => t.field === field && t.unit === "percent")
            ? value / 100
            : value;
      }
    }
    if (plan.hsaEligible === false) plan.employerHsa = 0;
    return plan;
  });
}

/** Only supported, unambiguous values enter the legacy annual engine. */
export function fieldsFromReview(review: ExtractionReview): LegacyFields {
  const fields = Object.fromEntries(
    LEGACY_FIELD_KEYS.map((k) => [
      k,
      {
        source: "missing",
        value: null,
        note: "Check this term in the benefit review and enter the calculator value below.",
      },
    ]),
  ) as LegacyFields;
  for (const key of LEGACY_FIELD_KEYS) {
    if (key === "healthPlans" || key === "defaultPlanId") continue;
    const terms = rootTerms(review, key);
    let value = uniqueTermValue(terms);
    if (value === null && terms.length && terms.every((t) => t.status === "none")) {
      if (key === "match") value = [];
      else if (key === "rothAvailable") value = false;
      else if (
        ["defaultEmployeePct", "lifeBasicMultiple", "lifeSupplementalMaxMultiple"].includes(key)
      )
        value = 0;
    }
    if (value !== undefined && value !== null) fields[key] = { source: "letter", value };
  }
  const periods =
    fields.payPeriods.source === "letter" && typeof fields.payPeriods.value === "number"
      ? fields.payPeriods.value
      : undefined;
  if (review.medicalPlanIdentity && !review.medicalPlanIdentity.confirmed) return fields;
  const plans = projectMedicalPlans(review, periods);
  const complete =
    plans.length > 0 &&
    plans.every(
      (p) =>
        typeof p.hsaEligible === "boolean" &&
        [p.premium, p.deductible, p.coinsurance, p.oopMax, p.employerHsa].every(
          (v) => typeof v === "number" && Number.isFinite(v),
        ),
    );
  if (complete) fields.healthPlans = { source: "letter", value: plans };
  const defaultName = uniqueTermValue(rootTerms(review, "defaultPlanId"));
  const defaultPlan =
    typeof defaultName === "string"
      ? plans.find(
          (p) => normalizeName(p.name) === normalizeName(defaultName) || p.id === defaultName,
        )
      : undefined;
  if (defaultPlan) fields.defaultPlanId = { source: "letter", value: defaultPlan.id };
  return fields;
}

/** Bridge for existing sample fixtures and older deployments; never claims new-category recall. */
export function reviewFromLegacy(
  fields: LegacyFields,
  coverage: "self" | "family",
  legacy = true,
): ExtractionReview {
  const terms: ReviewTerm[] = [];
  const add = (
    category: ReviewTerm["category"],
    benefit: string,
    field: string,
    value: unknown,
    unit: ReviewTerm["unit"],
    extra: Partial<ReviewTerm["context"]> = {},
  ) => {
    terms.push({
      id: `term-${terms.length + 1}`,
      category,
      benefit,
      field,
      label: field,
      status: "found",
      value: value as TermValue,
      unit,
      context: {
        coverage: "unspecified",
        network: "not_applicable",
        year: null,
        condition: "",
        basis: "",
        frequency: "unspecified",
        share: "not_applicable",
        ...extra,
      },
      evidence: [],
    });
  };
  for (const key of LEGACY_FIELD_KEYS) {
    const f = fields[key];
    if (f.source !== "letter" || key === "healthPlans" || key === "defaultPlanId") continue;
    const category =
      key === "match" || key === "rothAvailable"
        ? "retirement_match"
        : key === "vesting"
          ? "vesting"
          : key === "defaultEmployeePct"
            ? "enrollment"
            : key.startsWith("life")
              ? "life"
              : "employment";
    add(
      category,
      category === "employment"
        ? "Job"
        : category === "life"
          ? "Life insurance"
          : "Retirement plan",
      key,
      f.value,
      key === "match"
        ? "tiers"
        : key === "vesting"
          ? "vesting"
          : typeof f.value === "boolean"
            ? "boolean"
            : key === "salary"
              ? "dollars"
              : typeof f.value === "number"
                ? "count"
                : "text",
    );
  }
  const health = fields.healthPlans;
  if (health.source === "letter" && Array.isArray(health.value))
    for (const p of health.value as Record<string, unknown>[]) {
      if (typeof p["name"] !== "string") continue;
      for (const field of [
        "name",
        "hsaEligible",
        "premium",
        "deductible",
        "coinsurance",
        "oopMax",
        "employerHsa",
      ]) {
        if (p[field] === undefined) continue;
        add(
          "medical",
          p["name"],
          field,
          p[field],
          field === "coinsurance"
            ? "fraction"
            : field === "name"
              ? "text"
              : field === "hsaEligible"
                ? "boolean"
                : "dollars",
          {
            coverage,
            network: ["deductible", "coinsurance", "oopMax"].includes(field)
              ? "in"
              : "not_applicable",
            frequency: "year",
          },
        );
      }
      if (fields.defaultPlanId.source === "letter" && fields.defaultPlanId.value === p["id"])
        add("enrollment", "Medical coverage", "defaultPlanId", p["name"], "text");
    }
  return { version: 1, coverage, terms, confirmed: false, legacy };
}
