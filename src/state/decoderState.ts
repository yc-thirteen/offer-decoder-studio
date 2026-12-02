/**
 * Decoder app state: one reducer, no React. The engine runs from this state in
 * deriveView(); components read the view and only format it.
 */
import sampleCasesJson from "@/data/sampleCases.json";
import {
  reviewLimitations,
  needsPlanIdentityReview,
  type ExtractionReview,
} from "../../supabase/functions/_shared/extractionReview";
import {
  calculate,
  calculateMonthlyPlan,
  blankMonthlyBudget,
  editableElections,
  employee401kDollars,
  hsaAllowance,
  validateElections,
  runCase,
  runOffer,
  projectCalcVesting,
  type CalcResult,
  type Elections,
  type CustomElections,
  type ElectionErrors,
  type MonthlyBudget,
  type MonthlyPlanResult,
  type Offer,
  type OfferResult,
  type Profile,
  type SampleCase,
} from "@/lib/engine";

// Fixture JSON infers per-case literal unions; cast to the engine's loose types.
export const SAMPLE_CASES: readonly SampleCase[] = (
  sampleCasesJson as unknown as { cases: SampleCase[] }
).cases;

/** Which elections the stubs show: what you get by doing nothing, or what the engine recommends. */
export type ElectionsMode = "default" | "recommended";
export type PlanMode = ElectionsMode | "custom";

export interface OfferPlanning {
  budget: MonthlyBudget;
  custom: CustomElections | null;
  revision: number;
  notice: string | null;
}

function emptyPlanning(revision = 0): OfferPlanning {
  return { budget: blankMonthlyBudget(), custom: null, revision, notice: null };
}
/** Amounts per year or per paycheck. */
export type PeriodMode = "annual" | "perPaycheck";
export type OfferSlot = 0 | 1;

export interface DecoderState {
  profile: Profile;
  /** The two stubs. null means the stub is empty. */
  offers: [Offer | null, Offer | null];
  offerReviews: [ExtractionReview | null, ExtractionReview | null];
  electionsMode: PlanMode;
  planning: [OfferPlanning, OfferPlanning];
  periodMode: PeriodMode;
  includeSigning: boolean;
  /** The sample last loaded from the picker; null after "Clear offers". Editing an offer keeps it. */
  sampleId: string | null;
}

export type DecoderAction =
  | { type: "loadSample"; sampleId: string }
  | { type: "setProfile"; patch: Partial<Profile> }
  | {
      type: "setOffer";
      slot: OfferSlot;
      offer: Offer | null;
      review?: ExtractionReview | undefined;
    }
  | { type: "clearOffers" }
  | { type: "setElectionsMode"; mode: PlanMode }
  | { type: "setCustomElections"; slot: OfferSlot; patch: Partial<CustomElections> }
  | { type: "resetCustomElections"; slot: OfferSlot }
  | { type: "setMonthlyBudget"; slot: OfferSlot; patch: Partial<MonthlyBudget> }
  | { type: "setPeriodMode"; mode: PeriodMode }
  | { type: "setIncludeSigning"; value: boolean }
  | { type: "setBonusIncluded"; slot: OfferSlot; id: string; value: boolean };

/** Profile used when nothing is loaded: the most common new-hire situation. */
export const BLANK_PROFILE: Profile = {
  filingStatus: "single",
  otherHouseholdWages: 0,
  coverage: "self",
  expectedMedicalSpend: 2000,
  hasEmergencyFund: true,
  hasHighInterestDebt: false,
  hasDependents: false,
  age: 25,
  currentSavings: 0,
};

export function findSample(sampleId: string): SampleCase | undefined {
  return SAMPLE_CASES.find((c) => c.id === sampleId);
}

/** State with a sample loaded. Copies, so edits never touch the imported JSON. */
function withSample(state: DecoderState, sample: SampleCase): DecoderState {
  const copy = structuredClone(sample);
  return {
    ...state,
    profile: copy.profile,
    offers: [copy.offers[0] ?? null, copy.offers[1] ?? null],
    offerReviews: [null, null],
    sampleId: sample.id,
    planning: [
      emptyPlanning(state.planning[0].revision + 1),
      emptyPlanning(state.planning[1].revision + 1),
    ],
  };
}

/** First load: the first sample, default elections, annual amounts. */
export function initialDecoderState(
  sampleId: string | null = SAMPLE_CASES[0]?.id ?? null,
): DecoderState {
  const base: DecoderState = {
    profile: { ...BLANK_PROFILE },
    offers: [null, null],
    offerReviews: [null, null],
    electionsMode: "default",
    planning: [emptyPlanning(), emptyPlanning()],
    periodMode: "annual",
    includeSigning: false,
    sampleId: null,
  };
  const sample = sampleId ? findSample(sampleId) : undefined;
  return sample ? withSample(base, sample) : base;
}

/** Start My plan from the last viewed preset; retain edits when switching back. */
function customPlanning(state: DecoderState): DecoderState["planning"] {
  return state.planning.map((p, slot) => {
    const offer = state.offers[slot];
    if (p.custom || !offer) return p;
    try {
      const result = runOffer(offer, state.profile, { includeSigning: state.includeSigning });
      const preset = state.electionsMode === "default" ? result.default : result.recommended;
      const custom = editableElections(offer, {
        planId: preset.planId,
        employeePct: preset.employeePct,
        accountType: preset.accountType,
        employeeHsa: preset.employeeHsa,
        ...(offer.defaults || offer.bonuses
          ? {
              hsaActive: preset.hsaFundingUnknown
                ? null
                : state.electionsMode === "default"
                  ? (offer.defaults?.hsaActive ?? null)
                  : true,
              defaultMode: false,
            }
          : {}),
      });
      const adjusted =
        employee401kDollars(offer, custom.employeePct!) <
        employee401kDollars(offer, preset.employeePct) - 0.01;
      return {
        ...p,
        custom,
        notice: adjusted
          ? `My plan starts at ${custom.employeePct}% to fit the annual contribution limits and the entered payroll increment. Review this setting before using the plan.`
          : p.notice,
      };
    } catch {
      return p;
    }
  }) as DecoderState["planning"];
}

function updatePlanning(state: DecoderState, slot: OfferSlot, next: OfferPlanning): DecoderState {
  const planning: DecoderState["planning"] = [...state.planning];
  planning[slot] = next;
  return { ...state, planning };
}

export function decoderReducer(state: DecoderState, action: DecoderAction): DecoderState {
  switch (action.type) {
    case "loadSample": {
      const sample = findSample(action.sampleId);
      return sample ? withSample(state, sample) : state;
    }
    case "setProfile": {
      const coverageChanged =
        action.patch.coverage !== undefined && action.patch.coverage !== state.profile.coverage;
      return {
        ...state,
        profile: { ...state.profile, ...action.patch },
        planning: coverageChanged
          ? (state.planning.map((p) => ({
              ...p,
              custom: null,
              revision: p.revision + 1,
              notice:
                "Coverage changed. My plan has been reset to the suggested settings; check this tier's benefits before continuing.",
            })) as DecoderState["planning"])
          : state.planning,
      };
    }
    case "setOffer": {
      const offers: DecoderState["offers"] = [...state.offers];
      const previous = offers[action.slot];
      offers[action.slot] = action.offer;
      const offerReviews: DecoderState["offerReviews"] = [...state.offerReviews];
      offerReviews[action.slot] = action.offer ? (action.review ?? null) : null;
      const p = state.planning[action.slot];
      const next =
        !action.offer || action.offer.id !== previous?.id
          ? emptyPlanning(p.revision + 1)
          : {
              ...p,
              custom: null,
              revision: p.revision + 1,
              notice:
                "Offer details changed. My plan has been reset to the suggested settings; your monthly expenses were kept.",
            };
      return updatePlanning({ ...state, offers, offerReviews }, action.slot, next);
    }
    case "clearOffers":
      return {
        ...state,
        offers: [null, null],
        offerReviews: [null, null],
        sampleId: null,
        planning: [
          emptyPlanning(state.planning[0].revision + 1),
          emptyPlanning(state.planning[1].revision + 1),
        ],
      };
    case "setElectionsMode":
      return {
        ...state,
        electionsMode: action.mode,
        planning: action.mode === "custom" ? customPlanning(state) : state.planning,
      };
    case "setCustomElections": {
      const base = { ...state, planning: customPlanning(state), electionsMode: "custom" as const };
      const p = base.planning[action.slot];
      if (!p.custom) return state;
      const custom = { ...p.custom, ...action.patch };
      const offer = state.offers[action.slot];
      if (offer && action.patch.planId !== undefined) {
        if (offer.defaults)
          custom.hsaActive = !!offer.healthPlans.find((p) => p.id === custom.planId)?.hsaEligible;
        const allowance = hsaAllowance(
          offer,
          state.profile,
          custom.planId,
          custom.hsaActive ?? !offer.defaults,
        );
        custom.employeeHsa = Math.min(custom.employeeHsa ?? 0, allowance);
      }
      return updatePlanning(base, action.slot, { ...p, custom, notice: null });
    }
    case "resetCustomElections": {
      const offer = state.offers[action.slot];
      if (!offer) return state;
      try {
        const p = state.planning[action.slot];
        const custom = editableElections(
          offer,
          runOffer(offer, state.profile, { includeSigning: state.includeSigning })
            .recommendedElections,
        );
        const base = {
          ...state,
          planning: customPlanning(state),
          electionsMode: "custom" as const,
        };
        return updatePlanning(base, action.slot, {
          ...p,
          custom,
          revision: p.revision + 1,
          notice: "My plan now uses the suggested contribution settings.",
        });
      } catch {
        return state;
      }
    }
    case "setMonthlyBudget": {
      const p = state.planning[action.slot];
      return updatePlanning(state, action.slot, { ...p, budget: { ...p.budget, ...action.patch } });
    }
    case "setIncludeSigning":
      return { ...state, includeSigning: action.value };
    case "setBonusIncluded": {
      const offer = state.offers[action.slot];
      if (!offer?.bonuses) return state;
      const offers: DecoderState["offers"] = [...state.offers];
      offers[action.slot] = {
        ...offer,
        bonuses: offer.bonuses.map((b) =>
          b.id === action.id ? { ...b, included: action.value } : b,
        ),
      };
      return { ...state, offers };
    }
    case "setPeriodMode":
      return { ...state, periodMode: action.mode };
  }
}

/** One stub's worth of engine output. */
export interface StubView {
  slot: OfferSlot;
  offer: Offer | null;
  /** Full engine output for this offer; null when the stub is empty or the engine rejected it. */
  result: OfferResult | null;
  /** The calculation for the current elections mode. */
  calc: CalcResult | null;
  elections: CustomElections | null;
  electionErrors: ElectionErrors;
  monthlyPlan: MonthlyPlanResult | null;
  /** Divide annual amounts by this to display them: 1 annual, payPeriods per paycheck. */
  divisor: number;
  /** The engine's message when it rejected the offer (it states the fix). */
  error: string | null;
  review?: ExtractionReview | null;
  limitations?: string[];
}

export interface DecoderView {
  stubs: [StubView, StubView];
  /** Winner offer ids; null unless both stubs have results. */
  winners: { default: string; recommended: string } | null;
  activeWinnerSlot: OfferSlot | null;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Run the engine on the state. Both offers together go through runCase so the winner logic is the engine's. */
export function deriveView(state: DecoderState): DecoderView {
  const { profile, offers, electionsMode, periodMode } = state;
  const results: [OfferResult | null, OfferResult | null] = [null, null];
  const errors: [string | null, string | null] = [null, null];
  let winners: DecoderView["winners"] = null;

  const [a, b] = offers;
  let ranTogether = false;
  if (a && b) {
    try {
      const r = runCase(
        { id: state.sampleId ?? "custom", profile, offers: [a, b] },
        { includeSigning: state.includeSigning },
      );
      results[0] = r.offers[0] ?? null;
      results[1] = r.offers[1] ?? null;
      winners = { default: r.winnerBy_default, recommended: r.winnerBy_recommended };
      ranTogether = true;
    } catch {
      // Fall through and run each offer alone so the error lands on the right stub.
    }
  }
  if (!ranTogether) {
    for (const slot of [0, 1] as const) {
      const o = offers[slot];
      if (!o) continue;
      try {
        results[slot] = runOffer(o, profile, { includeSigning: state.includeSigning });
      } catch (e) {
        errors[slot] = message(e);
      }
    }
  }

  const stub = (slot: OfferSlot): StubView => {
    const offer = offers[slot];
    const result = results[slot];
    const periods = offer && offer.payPeriods > 0 ? offer.payPeriods : 1;
    const planning = state.planning[slot];
    const review = state.offerReviews[slot];
    const limitations = review ? reviewLimitations(review) : [];
    const elections: CustomElections | null = !result
      ? null
      : electionsMode === "custom"
        ? (planning.custom ??
          (offer ? editableElections(offer, result.recommendedElections) : null))
        : electionsMode === "recommended"
          ? result.recommendedElections
          : {
              planId: result.default.planId,
              employeePct: result.default.employeePct,
              accountType: result.default.accountType,
              employeeHsa: result.default.employeeHsa,
              ...(offer?.defaults || offer?.bonuses
                ? { hsaActive: offer.defaults ? offer.defaults.hsaActive : true, defaultMode: true }
                : {}),
            };
    const electionErrors =
      offer && elections && electionsMode === "custom"
        ? validateElections(offer, profile, elections, { includeSigning: state.includeSigning })
        : {};
    let calc: CalcResult | null = null;
    let error = errors[slot];
    if (Object.keys(electionErrors).length)
      error = "Fix the contribution fields in Your monthly plan to see updated results.";
    else if (result && offer) {
      try {
        calc =
          electionsMode === "custom"
            ? calculate(offer, profile, elections as Elections, {
                includeSigning: state.includeSigning,
              })
            : result[electionsMode];
      } catch (e) {
        error = message(e);
      }
    }
    if (review && (!review.confirmed || review.coverage !== profile.coverage)) {
      error = "Review this offer's document terms for the selected coverage before calculating.";
      calc = null;
    }
    const identityPending = needsPlanIdentityReview(review);
    if (identityPending) {
      error =
        "Confirm the medical plan inventory in Edit offer before calculating or comparing plans.";
      calc = null;
    }
    if (result?.default.estimateIssues?.length) limitations.push(...result.default.estimateIssues);
    if (calc?.estimateIssues) limitations.push(...calc.estimateIssues);
    if (calc?.retirementFunding && offer) {
      limitations.push(...calc.retirementFunding.issues, ...projectCalcVesting(offer, calc).issues);
    }
    return {
      slot,
      offer,
      result: identityPending ? null : result,
      calc,
      elections,
      electionErrors,
      monthlyPlan: calc ? calculateMonthlyPlan(calc, planning.budget) : null,
      divisor: periodMode === "perPaycheck" ? periods : 1,
      error,
      review,
      limitations: [...new Set(limitations)],
    };
  };
  const stubs: DecoderView["stubs"] = [stub(0), stub(1)];
  const [first, second] = stubs;
  const partial = stubs.some((s) => s.limitations?.length || (s.review && !s.review.confirmed));
  const activeWinnerSlot =
    !partial && first.calc && second.calc
      ? second.calc.bottomLine > first.calc.bottomLine
        ? 1
        : 0
      : null;
  return { stubs, winners: partial ? null : winners, activeWinnerSlot };
}
