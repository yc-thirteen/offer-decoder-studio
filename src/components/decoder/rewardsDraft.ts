/** Editable compensation/default rules; extraction context remains evidence, never implicit calculation authority. */
import {
  bonusRuleIssues,
  legacyDefaults,
  type Bonus,
  type EmployerDefaults,
  type Offer,
} from "@/lib/engine";
import {
  effectiveValue,
  normalizeName,
  usableTerm,
  type ExtractionReview,
} from "../../../supabase/functions/_shared/extractionReview";
export type BonusDraft = Omit<Bonus, "amount" | "employeePct"> & {
  amount: string;
  employeePct: string;
};
export type DefaultsDraft = Omit<EmployerDefaults, "outsideAnnualCost"> & {
  outsideAnnualCost: string;
};
let serial = 0;
export function blankBonus(kind: Bonus["kind"] = "signing"): BonusDraft {
  return {
    id: `bonus-${++serial}`,
    name: kind === "signing" ? "Signing bonus" : "Annual target bonus",
    kind,
    amount: "",
    unit: "dollars",
    certainty: kind === "signing" ? "unknown" : "at_risk",
    eligibility: "unknown",
    included: kind === "signing",
    award: "",
    paymentTiming: "",
    condition: "",
    repayment: "",
    employeePct: "0",
    employeeEligible: null,
    defaultTiming: "unknown",
    employerRules: {},
    sourceTermIds: [],
  };
}
export function bonusDraft(b: Bonus): BonusDraft {
  return { ...b, amount: String(b.amount), employeePct: String(b.employeePct) };
}
export function defaultsDraft(d: EmployerDefaults): DefaultsDraft {
  return {
    ...d,
    outsideAnnualCost: d.outsideAnnualCost === null ? "" : String(d.outsideAnnualCost),
  };
}
export function defaultsFromOffer(o: Offer): DefaultsDraft {
  return defaultsDraft(o.defaults ?? legacyDefaults(o));
}
function number(s: string): number | null {
  const t = s.replace(/[$,%\s]/g, "");
  return /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(t) && Number.isFinite(Number(t)) ? Number(t) : null;
}
export function validateRewards(bonuses?: BonusDraft[], defaults?: DefaultsDraft) {
  const errors: Record<string, string> = {};
  const result = bonuses?.map((b) => {
    const amount = number(b.amount),
      pct = number(b.employeePct);
    if (amount === null) errors[`bonus.${b.id}.amount`] = "Enter a nonnegative bonus amount.";
    if (pct === null || pct > 100)
      errors[`bonus.${b.id}.employeePct`] = "Enter a bonus contribution percentage from 0 to 100.";
    if (!b.name.trim()) errors[`bonus.${b.id}.name`] = "Name this bonus.";
    return { ...b, amount: amount ?? 0, employeePct: pct ?? 0 };
  });
  const issues = bonusRuleIssues(result ?? []);
  if (issues.length) errors["bonuses"] = issues.join(" ");
  let resolved: EmployerDefaults | undefined;
  if (defaults) {
    const cost = defaults.outsideAnnualCost.trim() ? number(defaults.outsideAnnualCost) : null;
    if (defaults.outsideAnnualCost.trim() && cost === null)
      errors["defaults.outsideAnnualCost"] =
        "Enter annual outside premiums plus expected medical bills, or leave unknown.";
    resolved = { ...defaults, outsideAnnualCost: cost };
  }
  return { bonuses: result, defaults: resolved, errors };
}
export function rewardsFromReview(review: ExtractionReview): {
  bonuses?: BonusDraft[];
  defaults?: DefaultsDraft;
} {
  const terms = review.terms.filter((t) => usableTerm(t) && t.status !== "none");
  const bonuses: BonusDraft[] = [];
  for (const category of ["signing_bonus", "recurring_bonus"] as const) {
    const candidates = terms.filter((t) => t.category === category);
    const keys = new Set(
      candidates.map((t) => `${normalizeName(t.benefit)}|${t.context.year ?? ""}`),
    );
    for (const key of keys) {
      const group = candidates.filter(
        (t) => `${normalizeName(t.benefit)}|${t.context.year ?? ""}` === key,
      );
      const amountTerms = group.filter((t) => t.field === "amount"),
        selected = amountTerms.filter((t) => t.selection === "use");
      const amounts = selected.length ? selected : amountTerms;
      if (!amounts.length) continue;
      const b = blankBonus(category === "signing_bonus" ? "signing" : "recurring");
      b.id = `bonus-${amounts[0]!.id}`;
      b.name = amounts[0]!.benefit;
      const values = [...new Set(amounts.map((t) => JSON.stringify(effectiveValue(t))))];
      const value = values.length === 1 ? effectiveValue(amounts[0]!) : null;
      b.amount =
        typeof value === "number" && ["dollars", "percent"].includes(amounts[0]!.unit)
          ? String(value)
          : "";
      b.unit = amounts[0]!.unit === "percent" ? "percent" : "dollars";
      b.award = String(amounts[0]!.context.year ?? "");
      b.condition = [...new Set(group.map((t) => t.context.condition).filter(Boolean))].join("; ");
      b.sourceTermIds = group.map((t) => t.id);
      const guarantee = group.find((t) => t.field === "guarantee");
      const g = guarantee ? effectiveValue(guarantee) : null;
      const wording = `${b.condition} ${group.flatMap((t) => t.evidence.map((e) => e.quote)).join(" ")}`;
      b.certainty =
        g === true || /^(guaranteed|yes)$/i.test(String(g))
          ? "guaranteed"
          : g === false || /discretionary|target|board approval/i.test(wording)
            ? "at_risk"
            : "unknown";
      b.included = b.kind === "signing" || b.certainty === "guaranteed";
      const timing = group.find((t) => t.field === "paymentTiming");
      b.paymentTiming = timing
        ? String(effectiveValue(timing) ?? "")
        : /first paycheck/i.test(wording)
          ? "First paycheck"
          : "";
      const repay = group.find((t) => /repay|clawback/i.test(t.field));
      b.repayment = repay ? String(effectiveValue(repay) ?? "") : "";
      bonuses.push(b);
    }
  }
  const relevant = review.terms.filter(
    (t) => ["enrollment", "hsa"].includes(t.category) && usableTerm(t),
  );
  let defaults: DefaultsDraft | undefined;
  if (relevant.length) {
    defaults = {
      medical: "unknown",
      outsideCoverage: "unknown",
      outsideAnnualCost: "",
      hsaElectionRequired: null,
      hsaActive: null,
      retirementEnrollment: "unknown",
      retirementDelay: "",
      coverageDelay: "",
      dental: "unknown",
      vision: "unknown",
      sourceTermIds: relevant.map((t) => t.id),
    };
    const medical = relevant.filter(
      (t) =>
        t.field === "defaultPlanId" &&
        ["unspecified", review.coverage].includes(t.context.coverage),
    );
    if (
      medical.some(
        (t) =>
          t.status === "none" ||
          effectiveValue(t) === false ||
          /^(waived|none|no coverage)$/i.test(String(effectiveValue(t))),
      )
    )
      defaults.medical = "waived";
    else if (medical.length === 1 && typeof effectiveValue(medical[0]!) === "string")
      defaults.medical = "plan";
    const election = relevant.filter((t) => t.category === "hsa" && t.field === "electionRequired");
    if (election.length && election.every((t) => effectiveValue(t) === true)) {
      defaults.hsaElectionRequired = true;
      defaults.hsaActive = false;
    } else if (election.length && election.every((t) => effectiveValue(t) === false))
      defaults.hsaElectionRequired = false;
    const rate = relevant.find((t) => t.field === "defaultEmployeePct");
    if (rate && typeof effectiveValue(rate) === "number")
      defaults.retirementEnrollment = Number(effectiveValue(rate)) > 0 ? "automatic" : "none";
    defaults.retirementDelay = String(
      effectiveValue(relevant.find((t) => t.field === "delay") ?? ({ value: "" } as never)) ?? "",
    ).replace(/^after\s+/i, "");
    defaults.coverageDelay = String(
      effectiveValue(
        relevant.find((t) => t.field === "coverageStart") ?? ({ value: "" } as never),
      ) ?? "",
    );
    for (const name of ["dental", "vision"] as const)
      if (
        review.terms.some((t) =>
          t.evidence.some((e) =>
            new RegExp(`${name}[^.]*waived|waived[^.]*${name}`, "i").test(e.quote),
          ),
        )
      )
        defaults[name] = "waived";
  }
  return { ...(bonuses.length ? { bonuses } : {}), ...(defaults ? { defaults } : {}) };
}
