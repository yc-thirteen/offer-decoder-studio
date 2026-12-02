/**
 * Engine types. Field names mirror harness/fixtures/cases.json (inputs) and
 * harness/fixtures/expected.json (outputs) exactly, so fixtures load without mapping.
 * Rules: harness/FINANCE_SPEC.md. Oracle: harness/reference/engine.py.
 * All dollar amounts are annual unless the name says otherwise.
 */

/** Single or married filing jointly. Head of household is out of scope for v1. */
export type FilingStatus = "single" | "mfj";

/** Health coverage tier; also selects the HSA limit. */
export type CoverageTier = "self" | "family";

export type AccountType = "traditional" | "roth";

/**
 * Two-letter code for one of the 50 states or DC (each has 2026 rules in stateTax.ts), or
 * OTHER, which uses Offer.customStateRate as a flat rate on wages.
 */
export type StateCode =
  | "AK"
  | "AL"
  | "AR"
  | "AZ"
  | "CA"
  | "CO"
  | "CT"
  | "DC"
  | "DE"
  | "FL"
  | "GA"
  | "HI"
  | "IA"
  | "ID"
  | "IL"
  | "IN"
  | "KS"
  | "KY"
  | "LA"
  | "MA"
  | "MD"
  | "ME"
  | "MI"
  | "MN"
  | "MO"
  | "MS"
  | "MT"
  | "NC"
  | "ND"
  | "NE"
  | "NH"
  | "NJ"
  | "NM"
  | "NV"
  | "NY"
  | "OH"
  | "OK"
  | "OR"
  | "PA"
  | "RI"
  | "SC"
  | "SD"
  | "TN"
  | "TX"
  | "UT"
  | "VA"
  | "VT"
  | "WA"
  | "WI"
  | "WV"
  | "WY"
  | "OTHER";

export interface Profile {
  filingStatus: FilingStatus;
  /** Spouse's wages, already net of their own pre-tax deductions. Used only when filing jointly. */
  otherHouseholdWages: number;
  coverage: CoverageTier;
  /** Expected total medical spending for the year (before insurance). */
  expectedMedicalSpend: number;
  /** Has a 3–6 month emergency fund. */
  hasEmergencyFund: boolean;
  hasHighInterestDebt: boolean;
  /** Anyone depends on your income. */
  hasDependents: boolean;
  age: number;
  currentSavings: number;
  /** Assumed combined income tax on retirement withdrawals, 0–1; omitted uses 15%. */
  retirementTaxRate?: number;
}

/** Manual flat estimate only. Never populated by the document reader. */
export interface LocalTax {
  rate: number;
  basis: "state_taxable" | "federal_wages" | "payroll_wages" | "gross";
}

export interface HealthPlan {
  id: string;
  name: string;
  hsaEligible: boolean;
  /** Employee premium per year for the profile's coverage tier. */
  premium: number;
  deductible: number;
  /** Employee's share after the deductible, 0–1. */
  coinsurance: number;
  oopMax: number;
  /** Employer HSA deposit per year; counts only when hsaEligible. */
  employerHsa: number;
}

/**
 * One cumulative band of pay. [{rate:1, upToPct:3}, {rate:0.5, upToPct:5}] means
 * 100% on the first 3% of pay and 50% on the next 2%.
 */
export interface MatchTier {
  /** Employer dollars per employee dollar in this band (1 = 100%). */
  rate: number;
  /** Upper edge of the band, in percent of salary. */
  upToPct: number;
}

export interface GradedStep {
  /** Years of service. */
  year: number;
  /** Vested percent from that year on, 0–100. */
  pct: number;
}

export type Vesting =
  | { type: "immediate" }
  | { type: "cliff"; years: number }
  | { type: "graded"; schedule: GradedStep[] };

/** History is explicit: an unknown rehire percentage/service record is not zero. */
export interface VestingHistory {
  mode: "new" | "rehire" | "unknown";
  priorVestedPct: number | null;
  creditedServiceYears: number | null;
  priorEmployerBalance: number | null;
  priorAppliesToNewMoney: boolean | null;
  futureService: "qualifies" | "does_not_qualify" | "unknown";
}

export interface ContributionBase {
  id: string;
  name: string;
  basis: "salary" | "eligible";
  /** Confirmed annual eligible compensation, before applying the plan compensation cap. */
  eligibleCompensation: number | null;
  eligibility: "eligible" | "ineligible" | "unknown";
  condition: string;
  vesting: Vesting | null;
  history: VestingHistory;
  /** Local links to confirmed extraction evidence; never model-generated calculation authority. */
  sourceTermIds: string[];
}

export type RetirementContribution = ContributionBase &
  (
    | {
        kind: "fixed";
        ratePct: number;
        annualDollars: number;
        additionalRatePct: number;
        threshold: "none" | "social_security" | "amount";
        thresholdAmount: number | null;
      }
    | { kind: "match"; tiers: MatchTier[] }
    | { kind: "discretionary"; rangeUnit: "percent" | "dollars"; min: number; max: number }
  );

export interface ComponentFunding {
  id: string;
  name: string;
  kind: RetirementContribution["kind"];
  baseline: number | null;
  min: number | null;
  max: number | null;
  issues: string[];
}

export interface RetirementFunding {
  components: ComponentFunding[];
  fixed: number;
  match: number;
  baseline: number;
  discretionaryMin: number | null;
  discretionaryMax: number | null;
  complete: boolean;
  issues: string[];
  annualAdditionLimit: number;
  exceedsLimit: boolean;
}

export interface RetirementTarget {
  employeePct: number;
  fullMatchEmployeePct: number;
  employeeDollars: number;
  baselineEmployer: number;
  totalSavings: number;
  targetDollars: number;
  gap: number;
  met: boolean;
  limited: boolean;
  fullMatchGap: number;
}

export interface VestingProjectionRow {
  year: number;
  components: {
    id: string;
    name: string;
    kind: RetirementContribution["kind"];
    vestedPct: number | null;
    fundedMin: number | null;
    fundedMax: number | null;
    keptMin: number | null;
    keptMax: number | null;
    atRiskMin: number | null;
    atRiskMax: number | null;
    priorAtRisk: number | null;
  }[];
  fundedMin: number | null;
  fundedMax: number | null;
  keptMin: number | null;
  keptMax: number | null;
  atRiskMin: number | null;
  atRiskMax: number | null;
  priorAtRisk: number | null;
}

export interface VestingProjection {
  rows: VestingProjectionRow[];
  issues: string[];
}

export interface Retirement {
  match: MatchTier[];
  /** Percent of salary you contribute if you elect nothing. */
  defaultEmployeePct: number;
  vesting: Vesting;
  rothAvailable: boolean;
  /** Present (including []) for the component model; legacy match/vesting are compatibility fields. */
  contributions?: RetirementContribution[];
  /** Confirmed payroll increment in percentage points; omitted uses 0.01% for illustration. */
  contributionStepPct?: number;
}

export interface LifeBenefit {
  /** Free basic coverage, as a multiple of salary. */
  basicMultiple: number;
  /** Maximum supplemental coverage you can buy through work, as a multiple of salary. */
  supplementalMaxMultiple: number;
}

export type ConfirmedEligibility = "eligible" | "ineligible" | "unknown";
export interface Bonus {
  id: string;
  name: string;
  kind: "signing" | "recurring";
  amount: number;
  unit: "dollars" | "percent";
  certainty: "guaranteed" | "at_risk" | "unknown";
  eligibility: ConfirmedEligibility;
  included: boolean;
  award: string;
  paymentTiming: string;
  condition: string;
  repayment: string;
  /** Explicit contribution rate on an eligible bonus; salary elections are independent. */
  employeePct: number;
  employeeEligible: boolean | null;
  defaultTiming: "before_enrollment" | "after_enrollment" | "unknown";
  employerRules: Record<
    string,
    { eligibility: ConfirmedEligibility; matchMethod: "separate" | "annual_true_up" | "unknown" }
  >;
  sourceTermIds: string[];
}
export interface EmployerDefaults {
  medical: "plan" | "waived" | "unknown";
  outsideCoverage: "uninsured" | "other" | "unknown";
  /** User-confirmed annual outside premiums plus medical bills; no assumed tax deduction. */
  outsideAnnualCost: number | null;
  hsaElectionRequired: boolean | null;
  hsaActive: boolean | null;
  retirementEnrollment: "automatic" | "none" | "unknown";
  retirementDelay: string;
  coverageDelay: string;
  dental: "enrolled" | "waived" | "unknown";
  vision: "enrolled" | "waived" | "unknown";
  sourceTermIds: string[];
}
export interface ComparisonScenario {
  includeSigning?: boolean;
}
export interface BonusResult {
  items: {
    id: string;
    name: string;
    kind: Bonus["kind"];
    gross: number;
    employee401k: number;
    atRisk: boolean;
  }[];
  gross: number;
  employee401k: number;
  incrementalNetPay: number;
  incrementalBottomLine: number;
  regularNetPay: number;
  regularEmployee401k: number;
  regularEmployerFunding: number;
  joining: boolean;
  atRiskIncluded: boolean;
  annualFunding: RetirementFunding;
  oneTimeFunding: RetirementFunding;
}

export interface Offer {
  id: string;
  employer: string;
  city: string;
  state: StateCode;
  /** Flat state rate (0–1), used only when state is OTHER. */
  customStateRate?: number;
  localTax?: LocalTax;
  salary: number;
  payPeriods: number;
  retirement: Retirement;
  healthPlans: HealthPlan[];
  /** The plan you get if you elect nothing. */
  defaultPlanId: string;
  life: LifeBenefit;
  bonuses?: Bonus[];
  defaults?: EmployerDefaults;
}

export interface Elections {
  planId: string;
  /** Employee 401(k) contribution, percent of salary. Dollars are capped at LIMIT_401K. */
  employeePct: number;
  accountType: AccountType;
  /** Employee HSA payroll contribution per year; ignored unless the plan is HSA-eligible. */
  employeeHsa: number;
  hsaActive?: boolean | null;
  defaultMode?: boolean;
}

/** Output of the full pay calculation for one offer under one set of elections. */
export interface CalcResult {
  planId: string;
  employeePct: number;
  accountType: AccountType;
  grossPay: number;
  employee401k: number;
  hitsLimit401k: boolean;
  traditional401k: number;
  roth401k: number;
  healthPremium: number;
  employeeHsa: number;
  federalIncomeTax: number;
  socialSecurity: number;
  medicare: number;
  stateIncomeTax: number;
  /** Omitted when no manual local-tax rate has been entered. */
  localIncomeTax?: number;
  /** The profile's explicit withdrawal-tax assumption; omitted uses 15%. */
  assumedRetirementTaxRate?: number;
  netPay: number;
  netPayPerPaycheck: number;
  employerMatch: number;
  /** Component results are additive; omitted for unchanged legacy fixtures. */
  retirementFunding?: RetirementFunding;
  employerHsa: number;
  savingsInYourName: number;
  savingsAfterFutureTax: number;
  expectedOutOfPocket: number;
  /** net pay + savings after future tax − expected out-of-pocket. UI: "Your yearly bottom line". */
  bottomLine: number;
  /** Federal marginal bracket rate, 0–1. */
  federalMarginalRate: number;
  /** Federal tax attributed to this job ÷ salary, in percent (e.g. 15.39). */
  federalAverageRateOnJob: number;
  bonuses?: BonusResult;
  regularPay?: CalcResult;
  estimateIssues?: string[];
  medicalCostUnknown?: boolean;
  cashPayUnknown?: boolean;
  hsaFundingUnknown?: boolean;
}

/** Life insurance sizing (7A slides 27–28). Null when nobody depends on your income. */
export interface LifeResult {
  humanCapital: number;
  householdWealth: number;
  lossShare: number;
  fractionEmployer: number;
  fractionIndividual: number;
  recommendedCoverageEmployer: number;
  recommendedCoverageIndividual: number;
  basicCoverage: number;
  recommendedSupplemental: number;
  recommendedIndividualPolicy: number;
  totalRecommendedCoverage: number;
}

/** Stable checklist ids; the UI writes the words. */
export type ChecklistId =
  | "raise-401k"
  | "unclaimed-match"
  | "pay-high-interest-debt"
  | "build-emergency-fund"
  | "switch-health-plan"
  | "default-plan-dominated"
  | "open-hsa"
  | "choose-roth"
  | "choose-traditional"
  | "life-insurance"
  | "skip-extra-life-insurance"
  | "check-w4"
  | "note-vesting-date";

/** [total medical spending, plan cost] at one breakpoint. */
export type CostPoint = [spend: number, cost: number];

export interface OfferResult {
  offerId: string;
  dominatedPlanIds: string[];
  recommendedElections: Elections;
  default: CalcResult;
  recommended: CalcResult;
  matchCapPct: number;
  maxMatchPctOfSalary: number;
  /** Vested percent at years 0 through 6. */
  vestedPctByYear: number[];
  retirementTarget?: RetirementTarget;
  vestingProjection?: VestingProjection;
  /** Plan id → cost at every breakpoint of the offer's plans. */
  planCostCurves: Record<string, CostPoint[]>;
  lifeInsurance: LifeResult | null;
  checklist: ChecklistId[];
}

export interface CaseResult {
  id: string;
  offers: OfferResult[];
  winnerBy_default: string;
  winnerBy_recommended: string;
}

/** A sample scenario as stored in cases.json. */
export interface SampleCase {
  id: string;
  title: string;
  teaches: string[];
  profile: Profile;
  offers: Offer[];
}
