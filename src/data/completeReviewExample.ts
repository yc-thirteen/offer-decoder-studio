/** Fictional, exact-match offline demonstration. No personal document content. */
import {
  CATEGORY_KEYS,
  EMPTY_CONTEXT,
  mergeReviewSections,
  type BenefitCategory,
  type SourceTerm,
  type TermContext,
  type TermValue,
} from "../../supabase/functions/_shared/extractionReview";

export const COMPLETE_EXAMPLE_OFFER = `Cedar Research offers you an Analyst role in Denver, CO.
Base salary is $108,000 annually, paid every two weeks (26 paychecks per year).
Tentative start: February 2027. The exact day is not yet set.
A $7,500 signing bonus is paid in your first paycheck.
The annual discretionary target bonus is $12,000 for performance year 2027 and $12,000 for 2028. Payment requires board approval and employment on the payment date; the payment date is not specified.
Rehires retain their prior vested percentage if the break in service is under four years. Prior vested percentage must be confirmed; another 1,000 service hours are required for new vesting credit.`;

export const COMPLETE_EXAMPLE_GUIDE = `Cedar Research 2026 Benefits Guide
Medical options: Summit HDHP with HSA and Valley PPO with HRA.
In-network, employee-only comparison:
Plan | Deductible | Your coinsurance | Out-of-pocket maximum | Employer account funding
Summit HDHP with HSA | $1,800 | 20% | $4,000 | $800 HSA annually
Valley PPO with HRA | $600 | 10% | $3,200 | $250 HRA annually
The appendix describes the same benefits as 80% plan-paid for Summit and 90% plan-paid for Valley.
Per-paycheck employee-only premiums: Summit $60; Valley $110 with wellness incentives or $160 without incentives. New hires receive the incentive rate for their first calendar year. Spouse and child coverage rates are not included in this example.
The HSA belongs to the employee. An active HSA election, even at $0, is required for employer funding. The HRA belongs to the employer and is not portable. Wellness deposits of up to $200 require qualifying actions.
PPO prescription coverage uses copayments; full prescription details must be requested.
Retirement: the firm contributes a fixed 3.5% of eligible compensation, with another 2% above the Social Security wage base. No employee contribution is required for the fixed contribution.
The retirement match is 50% of the first 6% of eligible compensation contributed each paycheck. Roth contributions are available.
A discretionary retirement contribution ranges from 0% to 4% of eligible compensation; employment on the final day of the year is required.
Employer retirement contributions vest 20% per qualifying year with at least 1,000 service hours.
If you do nothing, medical coverage is employee-only Summit HDHP; dental and vision are waived. Health coverage starts on the first day of the month after hire. Retirement automatically enrolls at 5% pretax after 45 days.
ESPP is separate: the employer matches 25% of the first 4% of base salary invested, stopping after $180,000 of annual base salary; purchases are monthly. No share discount is specified.
Basic life insurance is 2 times base salary, capped at $400,000. Supplemental life is available up to 4 times base salary, with underwriting above 2 times salary.
Dental, vision, disability, and paid leave are offered; their full terms are in separate plan documents.`;

function sourceTerm(
  category: BenefitCategory,
  benefit: string,
  field: string,
  value: TermValue,
  unit: SourceTerm["unit"],
  quote: string,
  context: Partial<TermContext> = {},
): SourceTerm {
  return {
    category,
    benefit,
    field,
    label: field.replace(/([A-Z])/g, " $1").toLowerCase(),
    status: "found",
    value,
    unit,
    context: { ...EMPTY_CONTEXT, ...context },
    evidence: [
      {
        document: COMPLETE_EXAMPLE_OFFER.includes(quote) ? "offerLetter" : "benefitsGuide",
        page: null,
        quote,
      },
    ],
  };
}

export function completeExampleReview(coverage: "self" | "family" = "self") {
  const terms: SourceTerm[] = [];
  const add = (...args: Parameters<typeof sourceTerm>) => terms.push(sourceTerm(...args));
  const job = "Cedar Research offers you an Analyst role in Denver, CO.";
  add("employment", "Job", "employer", "Cedar Research", "text", job);
  add("employment", "Job", "city", "Denver", "text", job);
  add("employment", "Job", "state", "CO", "text", job);
  const pay = "Base salary is $108,000 annually, paid every two weeks (26 paychecks per year).";
  add("employment", "Job", "salary", 108000, "dollars", pay);
  add("employment", "Job", "payPeriods", 26, "count", pay);
  add(
    "employment",
    "Job",
    "startDate",
    "February 2027 (tentative; day not stated)",
    "date",
    "Tentative start: February 2027. The exact day is not yet set.",
  );
  add("employment", "Guide", "planYear", 2026, "count", "Cedar Research 2026 Benefits Guide", {
    year: 2026,
  });
  const scope: Partial<TermContext> = {
    coverage: "self",
    network: "in",
    year: 2026,
    frequency: "year",
  };
  for (const [name, deductible, coins, maximum, deposit, eligible] of [
    ["Summit HDHP with HSA", 1800, 20, 4000, 800, true],
    ["Valley PPO with HRA", 600, 10, 3200, 250, false],
  ] as const) {
    const quote = `${name} | $${deductible.toLocaleString("en-US")} | ${coins}% | $${maximum.toLocaleString("en-US")} | $${deposit} ${eligible ? "HSA" : "HRA"} annually`;
    add("medical", name, "name", name, "text", quote, scope);
    add("medical", name, "hsaEligible", eligible, "boolean", quote, scope);
    add("medical", name, "deductible", deductible, "dollars", quote, scope);
    add("medical", name, "coinsurance", coins, "percent", quote, { ...scope, share: "employee" });
    add("medical", name, "oopMax", maximum, "dollars", quote, scope);
    add(
      "medical",
      name,
      eligible ? "employerHsa" : "employerHra",
      deposit,
      "dollars",
      quote,
      scope,
    );
    add(eligible ? "hsa" : "hra", name, "deposit", deposit, "dollars", quote, scope);
  }
  const premium =
    "Per-paycheck employee-only premiums: Summit $60; Valley $110 with wellness incentives or $160 without incentives.";
  add("medical", "Summit HDHP with HSA", "premium", 60, "dollars", premium, {
    ...scope,
    frequency: "paycheck",
  });
  add("medical", "Valley PPO with HRA", "premium", 110, "dollars", premium, {
    ...scope,
    frequency: "paycheck",
    condition: "Wellness incentives earned; first calendar year for new hires",
  });
  add("medical", "Valley PPO with HRA", "premium", 160, "dollars", premium, {
    ...scope,
    frequency: "paycheck",
    condition: "No wellness incentives",
  });
  add(
    "medical",
    "Valley PPO with HRA",
    "prescriptions",
    "Copayments; details not supplied",
    "text",
    "PPO prescription coverage uses copayments; full prescription details must be requested.",
    scope,
  );
  const fixed =
    "Retirement: the firm contributes a fixed 3.5% of eligible compensation, with another 2% above the Social Security wage base.";
  add("retirement_fixed", "Basic retirement account", "rate", 3.5, "percent", fixed, {
    year: 2026,
    basis: "Eligible compensation",
  });
  add("retirement_fixed", "Basic retirement account", "additionalRate", 2, "percent", fixed, {
    year: 2026,
    basis: "Eligible compensation",
    condition: "Only compensation above the Social Security wage base",
  });
  const match =
    "The retirement match is 50% of the first 6% of eligible compensation contributed each paycheck.";
  add("retirement_match", "Retirement plan", "match", [{ rate: 0.5, upToPct: 6 }], "tiers", match, {
    year: 2026,
    basis: "Eligible compensation",
    frequency: "paycheck",
  });
  add(
    "retirement_match",
    "Retirement plan",
    "rothAvailable",
    true,
    "boolean",
    "Roth contributions are available.",
    { year: 2026 },
  );
  add(
    "retirement_discretionary",
    "Variable retirement account",
    "range",
    { min: 0, max: 4 },
    "range",
    "A discretionary retirement contribution ranges from 0% to 4% of eligible compensation; employment on the final day of the year is required.",
    { year: 2026, basis: "Eligible compensation", condition: "Employed on final day of year" },
  );
  add(
    "vesting",
    "Employer retirement contributions",
    "vesting",
    { type: "graded", schedule: [1, 2, 3, 4, 5].map((year) => ({ year, pct: year * 20 })) },
    "vesting",
    "Employer retirement contributions vest 20% per qualifying year with at least 1,000 service hours.",
    { year: 2026, condition: "At least 1,000 service hours in a qualifying year" },
  );
  add(
    "vesting",
    "Rehire provisions",
    "rehire",
    "Prior vested percentage must be confirmed",
    "text",
    "Rehires retain their prior vested percentage if the break in service is under four years.",
    { condition: "Break in service under four years; prior vested percentage unknown" },
  );
  const defaults =
    "If you do nothing, medical coverage is employee-only Summit HDHP; dental and vision are waived.";
  add("enrollment", "Medical coverage", "defaultPlanId", "Summit HDHP with HSA", "text", defaults, {
    year: 2026,
    coverage: "self",
  });
  add(
    "enrollment",
    "Retirement plan",
    "defaultEmployeePct",
    5,
    "percent",
    "Retirement automatically enrolls at 5% pretax after 45 days.",
    { year: 2026 },
  );
  add(
    "enrollment",
    "Retirement plan",
    "delay",
    "45 days",
    "text",
    "Retirement automatically enrolls at 5% pretax after 45 days.",
    { year: 2026 },
  );
  add(
    "enrollment",
    "Health coverage",
    "coverageStart",
    "First day of the month after hire",
    "text",
    "Health coverage starts on the first day of the month after hire.",
    { year: 2026 },
  );
  add(
    "hsa",
    "Summit HDHP with HSA",
    "electionRequired",
    true,
    "boolean",
    "An active HSA election, even at $0, is required for employer funding.",
    { year: 2026 },
  );
  add(
    "hra",
    "Valley PPO with HRA",
    "ownership",
    "Employer owned; not portable",
    "text",
    "The HRA belongs to the employer and is not portable.",
    { year: 2026 },
  );
  const espp =
    "ESPP is separate: the employer matches 25% of the first 4% of base salary invested, stopping after $180,000 of annual base salary; purchases are monthly.";
  add("espp", "Stock purchase plan", "match", [{ rate: 0.25, upToPct: 4 }], "tiers", espp, {
    year: 2026,
    basis: "Base salary",
    condition: "Match stops after $180,000 of annual base salary",
    frequency: "month",
  });
  add(
    "signing_bonus",
    "Signing bonus",
    "amount",
    7500,
    "dollars",
    "A $7,500 signing bonus is paid in your first paycheck.",
    { year: 2027, frequency: "once", condition: "Paid in first paycheck" },
  );
  for (const year of [2027, 2028])
    add(
      "recurring_bonus",
      "Annual target bonus",
      "amount",
      12000,
      "dollars",
      "The annual discretionary target bonus is $12,000 for performance year 2027 and $12,000 for 2028.",
      {
        year,
        frequency: "year",
        condition:
          "Discretionary; board approval and employed on payment date; payment date not stated",
      },
    );
  add(
    "life",
    "Life insurance",
    "lifeBasicMultiple",
    2,
    "count",
    "Basic life insurance is 2 times base salary, capped at $400,000.",
    { year: 2026 },
  );
  add(
    "life",
    "Life insurance",
    "lifeSupplementalMaxMultiple",
    4,
    "count",
    "Supplemental life is available up to 4 times base salary, with underwriting above 2 times salary.",
    { year: 2026 },
  );
  for (const category of ["dental", "vision", "disability", "leave"] as const)
    add(
      category,
      BENEFIT_NAME[category],
      "terms",
      "Offered; detailed terms not provided",
      "text",
      "Dental, vision, disability, and paid leave are offered; their full terms are in separate plan documents.",
      { year: 2026 },
    );
  return mergeReviewSections([{ checkedCategories: [...CATEGORY_KEYS], terms }], coverage, [
    { id: "offerLetter", text: COMPLETE_EXAMPLE_OFFER },
    { id: "benefitsGuide", text: COMPLETE_EXAMPLE_GUIDE },
  ]);
}
const BENEFIT_NAME = {
  dental: "Dental",
  vision: "Vision",
  disability: "Disability",
  leave: "Paid leave",
};
