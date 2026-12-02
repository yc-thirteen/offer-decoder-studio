/** Retirement editor conversions. Source wording is retained; only structured rules become math. */
import {
  newHireHistory,
  retirementRuleIssues,
  type RetirementContribution,
  type Vesting,
} from "@/lib/engine";
import {
  effectiveValue,
  normalizeName,
  usableTerm,
  type ExtractionReview,
  type ReviewTerm,
  type TermValue,
} from "../../../supabase/functions/_shared/extractionReview";
import type { OfferDraft, TierDraft, StepDraft } from "./offerDraft";

export interface RetirementComponentDraft {
  id: string;
  name: string;
  kind: RetirementContribution["kind"];
  basis: "salary" | "eligible";
  eligibleCompensation: string;
  eligibility: "eligible" | "ineligible" | "unknown";
  condition: string;
  ratePct: string;
  annualDollars: string;
  additionalRatePct: string;
  threshold: "none" | "social_security" | "amount";
  thresholdAmount: string;
  tiers: TierDraft[];
  rangeUnit: "" | "percent" | "dollars";
  min: string;
  max: string;
  vestingType: "" | Vesting["type"];
  cliffYears: string;
  steps: StepDraft[];
  historyMode: "new" | "rehire" | "unknown";
  priorVestedPct: string;
  creditedServiceYears: string;
  priorEmployerBalance: string;
  priorAppliesToNewMoney: "yes" | "no" | "unknown";
  futureService: "qualifies" | "does_not_qualify" | "unknown";
  sourceTermIds: string[];
}
let counter = 0;
export const retirementKey = () => `retirement-${++counter}`;
export function blankContribution(
  kind: RetirementContribution["kind"] = "fixed",
): RetirementComponentDraft {
  return {
    id: retirementKey(),
    name:
      kind === "fixed"
        ? "Fixed employer contribution"
        : kind === "match"
          ? "Employer match"
          : "Discretionary contribution",
    kind,
    basis: "salary",
    eligibleCompensation: "",
    eligibility: "unknown",
    condition: "",
    ratePct: "0",
    annualDollars: "0",
    additionalRatePct: "0",
    threshold: "none",
    thresholdAmount: "",
    tiers: [],
    rangeUnit: "percent",
    min: "0",
    max: "",
    vestingType: "",
    cliffYears: "",
    steps: [],
    historyMode: "unknown",
    priorVestedPct: "",
    creditedServiceYears: "",
    priorEmployerBalance: "",
    priorAppliesToNewMoney: "unknown",
    futureService: "qualifies",
    sourceTermIds: [],
  };
}
export function componentDraft(c: RetirementContribution): RetirementComponentDraft {
  const d = blankContribution(c.kind),
    h = c.history,
    v = c.vesting;
  Object.assign(d, {
    id: c.id,
    name: c.name,
    basis: c.basis,
    eligibleCompensation: c.eligibleCompensation === null ? "" : String(c.eligibleCompensation),
    eligibility: c.eligibility,
    condition: c.condition,
    vestingType: v?.type ?? "",
    cliffYears: v?.type === "cliff" ? String(v.years) : "",
    steps:
      v?.type === "graded"
        ? v.schedule.map((s) => ({
            key: retirementKey(),
            year: String(s.year),
            pct: String(s.pct),
          }))
        : [],
    historyMode: h.mode,
    priorVestedPct: h.priorVestedPct === null ? "" : String(h.priorVestedPct),
    creditedServiceYears: h.creditedServiceYears === null ? "" : String(h.creditedServiceYears),
    priorEmployerBalance: h.priorEmployerBalance === null ? "" : String(h.priorEmployerBalance),
    priorAppliesToNewMoney:
      h.priorAppliesToNewMoney === null ? "unknown" : h.priorAppliesToNewMoney ? "yes" : "no",
    futureService: h.futureService,
    sourceTermIds: c.sourceTermIds,
  });
  if (c.kind === "fixed")
    Object.assign(d, {
      ratePct: String(c.ratePct),
      annualDollars: String(c.annualDollars),
      additionalRatePct: String(c.additionalRatePct),
      threshold: c.threshold,
      thresholdAmount: c.thresholdAmount === null ? "" : String(c.thresholdAmount),
    });
  if (c.kind === "match")
    d.tiers = c.tiers.map((t) => ({
      key: retirementKey(),
      ratePct: String(t.rate * 100),
      rateExact: t.rate,
      upToPct: String(t.upToPct),
    }));
  if (c.kind === "discretionary")
    Object.assign(d, { rangeUnit: c.rangeUnit, min: String(c.min), max: String(c.max) });
  return d;
}
export function upgradeRetirement(d: OfferDraft): RetirementComponentDraft[] {
  if (!d.tiers.length) return [];
  const c = blankContribution("match");
  return [
    {
      ...c,
      tiers: d.tiers,
      eligibility: "eligible",
      vestingType: d.vestingType,
      cliffYears: d.cliffYears,
      steps: d.steps,
      historyMode: "new",
      priorVestedPct: "0",
      creditedServiceYears: "0",
      priorEmployerBalance: "0",
      priorAppliesToNewMoney: "yes",
    },
  ];
}
function number(text: string): number | null {
  const t = text.replace(/[$,%\s]/g, "");
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
export function validateRetirementDraft(drafts: RetirementComponentDraft[]): {
  contributions: RetirementContribution[];
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  const contributions = drafts.map((d) => {
    const key = (f: string) => `retirement.${d.id}.${f}`;
    const read = (f: keyof RetirementComponentDraft, optional = false) => {
      const text = String(d[f]),
        n = number(text);
      if (n === null && !(optional && !text.trim()))
        errors[key(f)] = "Enter a nonnegative number, or 0.";
      return n;
    };
    let vesting: Vesting | null = null;
    if (d.vestingType === "immediate") vesting = { type: "immediate" };
    if (d.vestingType === "cliff") vesting = { type: "cliff", years: read("cliffYears") ?? 0 };
    if (d.vestingType === "graded")
      vesting = {
        type: "graded",
        schedule: d.steps.map((s) => ({ year: number(s.year) ?? -1, pct: number(s.pct) ?? -1 })),
      };
    const history =
      d.historyMode === "new"
        ? { ...newHireHistory(), futureService: d.futureService }
        : {
            mode: d.historyMode,
            priorVestedPct: read("priorVestedPct", true),
            creditedServiceYears: read("creditedServiceYears", true),
            priorEmployerBalance: read("priorEmployerBalance", true),
            priorAppliesToNewMoney:
              d.priorAppliesToNewMoney === "unknown" ? null : d.priorAppliesToNewMoney === "yes",
            futureService: d.futureService,
          };
    const base = {
      id: d.id,
      name: d.name,
      basis: d.basis,
      eligibleCompensation: read("eligibleCompensation", true),
      eligibility: d.eligibility,
      condition: d.condition,
      vesting,
      history,
      sourceTermIds: d.sourceTermIds,
    };
    let c: RetirementContribution;
    if (d.kind === "fixed")
      c = {
        ...base,
        kind: d.kind,
        ratePct: read("ratePct") ?? 0,
        annualDollars: read("annualDollars") ?? 0,
        additionalRatePct: d.threshold === "none" ? 0 : (read("additionalRatePct") ?? 0),
        threshold: d.threshold,
        thresholdAmount: read("thresholdAmount", true),
      };
    else if (d.kind === "match") {
      if (!d.tiers.length)
        errors[key("tiers")] = "Add the match tiers, or remove this contribution.";
      c = {
        ...base,
        kind: d.kind,
        tiers: d.tiers.map((t) => ({
          rate:
            t.rateExact !== undefined && String(t.rateExact * 100) === t.ratePct
              ? t.rateExact
              : (number(t.ratePct) ?? -100) / 100,
          upToPct: number(t.upToPct) ?? -1,
        })),
      };
    } else
      c = {
        ...base,
        kind: d.kind,
        rangeUnit: d.rangeUnit || "percent",
        min: read("min") ?? 0,
        max: read("max") ?? 0,
      };
    if (d.kind === "discretionary" && !d.rangeUnit)
      errors[key("rangeUnit")] = "Confirm whether the range is percentages or annual dollars.";
    const issues = retirementRuleIssues([c]);
    if (issues.length) errors[key("rules")] = issues.join(" ");
    return c;
  });
  if (new Set(drafts.map((d) => d.id)).size !== drafts.length)
    errors["retirementComponents"] = "Each contribution needs a unique ID.";
  return { contributions, errors };
}

const fields = {
  retirement_fixed: ["rate", "additionalRate", "amount"],
  retirement_match: ["match"],
  retirement_discretionary: ["range"],
} as const;
export function retirementDraftFromReview(
  review: ExtractionReview,
): RetirementComponentDraft[] | undefined {
  const result: RetirementComponentDraft[] = [];
  const source = review.terms.filter((t) => usableTerm(t) && t.status !== "none");
  const vestings = source.filter((t) => t.category === "vesting" && t.field === "vesting");
  for (const category of Object.keys(fields) as (keyof typeof fields)[]) {
    const all = source.filter(
      (t) => t.category === category && (fields[category] as readonly string[]).includes(t.field),
    );
    for (const name of new Set(all.map((t) => normalizeName(t.benefit)))) {
      const terms = all.filter((t) => normalizeName(t.benefit) === name);
      const d = blankContribution(
        category === "retirement_fixed"
          ? "fixed"
          : category === "retirement_match"
            ? "match"
            : "discretionary",
      );
      d.id = `ret-${terms[0]!.id}`;
      d.name = terms[0]!.benefit;
      d.sourceTermIds = terms.map((t) => t.id);
      d.condition = [...new Set(terms.map((t) => t.context.condition).filter(Boolean))].join("; ");
      const bases = [...new Set(terms.map((t) => t.context.basis.toLowerCase()).filter(Boolean))];
      d.basis =
        bases.length === 1 && ["salary", "base salary"].includes(bases[0]!) ? "salary" : "eligible";
      const get = (field: string) => {
        const ts = terms.filter((t) => t.field === field),
          selected = ts.filter((t) => t.selection === "use");
        const candidates = selected.length ? selected : ts;
        const values = [...new Set(candidates.map((t) => JSON.stringify(effectiveValue(t))))];
        if (values.length !== 1) return null;
        const term = candidates[0]!,
          value = effectiveValue(term);
        if (["rate", "additionalRate"].includes(field) && typeof value === "number")
          return term.unit === "fraction"
            ? Number((value * 100).toPrecision(12))
            : term.unit === "percent"
              ? value
              : null;
        return value;
      };
      if (d.kind === "fixed") {
        const rate = get("rate"),
          amount = get("amount"),
          additional = get("additionalRate");
        d.ratePct =
          typeof rate === "number"
            ? String(rate)
            : terms.some((t) => t.field === "rate")
              ? ""
              : "0";
        d.annualDollars =
          typeof amount === "number" &&
          terms.filter((t) => t.field === "amount").every((t) => t.context.frequency === "year")
            ? String(amount)
            : terms.some((t) => t.field === "amount")
              ? ""
              : "0";
        if (terms.some((t) => t.field === "additionalRate")) {
          d.additionalRatePct = typeof additional === "number" ? String(additional) : "";
          d.threshold = /social security (?:wage base|wage cap)/i.test(d.condition)
            ? "social_security"
            : "amount";
        }
      } else if (d.kind === "match") {
        const tiers = get("match");
        if (Array.isArray(tiers))
          d.tiers = tiers
            .filter((t): t is { rate: number; upToPct: number } => "rate" in t)
            .map((t) => ({
              key: retirementKey(),
              ratePct: String(t.rate * 100),
              rateExact: t.rate,
              upToPct: String(t.upToPct),
            }));
      } else {
        const range = get("range");
        if (range && typeof range === "object" && "min" in range) {
          d.min = String(range.min);
          d.max = String(range.max);
        } else {
          d.min = "";
          d.max = "";
        }
        // A range without an explicit percent or dollar basis needs user confirmation.
        d.rangeUnit = terms.every((t) => t.unit === "dollars")
          ? "dollars"
          : terms.every((t) => t.unit === "percent")
            ? "percent"
            : "";
      }
      const relevant = vestings.filter((t) => normalizeName(t.benefit) === name);
      // A schedule named for one account is not automatically shared by all accounts.
      const applicable = relevant.length
        ? relevant
        : vestings.filter((t) =>
            /(?:all|employer)\s+(?:retirement\s+)?contributions/i.test(t.benefit),
          );
      if (applicable.length === 1) {
        const v = effectiveValue(applicable[0]!);
        if (v && typeof v === "object" && "type" in v) {
          d.vestingType = v.type;
          d.cliffYears = v.type === "cliff" ? String(v.years) : "";
          d.steps =
            v.type === "graded"
              ? v.schedule.map((s) => ({
                  key: retirementKey(),
                  year: String(s.year),
                  pct: String(s.pct),
                }))
              : [];
          d.sourceTermIds.push(applicable[0]!.id);
          if (applicable[0]!.context.condition)
            d.condition += `${d.condition ? "; " : ""}${applicable[0]!.context.condition}`;
        }
      }
      result.push(d);
    }
  }
  return result.length ? result : undefined;
}

/** The exact fields supported by a component, used to attach local calculation bindings. */
export function modeledRetirementValue(
  t: ReviewTerm,
  c: RetirementContribution,
): TermValue | undefined {
  if (c.kind === "fixed" && t.category === "retirement_fixed") {
    if (t.field === "rate") return t.unit === "fraction" ? c.ratePct / 100 : c.ratePct;
    if (t.field === "amount" && t.context.frequency === "year") return c.annualDollars;
    if (
      t.field === "additionalRate" &&
      c.threshold !== "none" &&
      (c.threshold !== "amount" || c.thresholdAmount !== null)
    )
      return t.unit === "fraction" ? c.additionalRatePct / 100 : c.additionalRatePct;
  }
  if (c.kind === "match" && t.category === "retirement_match" && t.field === "match")
    return c.tiers;
  if (
    c.kind === "discretionary" &&
    t.category === "retirement_discretionary" &&
    t.field === "range"
  )
    return { min: c.min, max: c.max };
  if (
    t.category === "vesting" &&
    t.field === "vesting" &&
    c.vesting &&
    c.history.mode !== "unknown" &&
    c.history.futureService !== "unknown" &&
    (c.history.mode !== "rehire" ||
      (c.history.priorVestedPct !== null &&
        c.history.creditedServiceYears !== null &&
        c.history.priorAppliesToNewMoney !== null))
  )
    return c.vesting;
  return undefined;
}
