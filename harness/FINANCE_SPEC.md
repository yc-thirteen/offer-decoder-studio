# Finance spec

The source of truth for every number on the site. `harness/reference/engine.py` implements this file exactly and generates `fixtures/expected.json`. The TypeScript engine in `src/lib/engine/` must match the fixtures to within $1. If this file and the Python disagree, the Python wins, and you note the discrepancy in PROGRESS.md. Never edit the fixtures by hand; change engine.py and this file together only for a documented bug or an explicitly approved product-policy change.

Lecture references: 4B = Taxes, 7A = Insurance, 7B = Retirement (Pascal Noel, Personal Finance).

## Constants (2026)

| Constant                                 | Value                                                                                                          | Source                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Federal brackets, single                 | 10% to 12,400 / 12% to 50,400 / 22% to 105,700 / 24% to 201,775 / 32% to 256,225 / 35% to 640,600 / 37% above  | 4B slide 7                         |
| Federal brackets, married filing jointly | 10% to 24,800 / 12% to 100,800 / 22% to 211,400 / 24% to 403,550 / 32% to 512,450 / 35% to 768,700 / 37% above | 4B slide 7                         |
| Standard deduction                       | 16,100 single, 32,200 joint                                                                                    | 4B slide 17                        |
| Social Security                          | 6.2% up to 184,500 of wages                                                                                    | 4B slide 6                         |
| Medicare                                 | 1.45%, plus 0.9% above 200,000 single / 250,000 joint                                                          | 4B slide 6                         |
| 401(k) employee limit                    | 24,500                                                                                                         | 7B slide 33                        |
| HSA limit (employee + employer combined) | 4,400 self, 8,750 family                                                                                       | 4B slide 47, 7A slide 36           |
| Retirement savings target                | 15% of pay, employee + employer                                                                                | 7B slides 24, 49                   |
| Tax rate in retirement                   | 15%                                                                                                            | 7B slide 7                         |
| Roth threshold                           | Roth if federal marginal rate ≤ 12%                                                                            | 7B slide 40                        |
| Life insurance markup                    | 20% through employer, 100% individually                                                                        | 7A slide 28                        |
| Risk aversion γ                          | 3                                                                                                              | 7A slide 27                        |
| Human capital                            | wage growth 5%, discount 10%, retire at 67                                                                     | 7A slide 27 (reproduces its $1.6M) |
| State income tax on wages                | IL 4.95%; 0% for TX, FL, WA, NV, TN, SD, WY, AK, NH; "Other" = user-entered flat rate                          |                                    |

Filing statuses supported: single and married filing jointly. Head of household is out of scope for v1 (the lectures don't give its standard deduction). The UI must say so plainly.

## Inputs

**Profile:** filing status; spouse's wages (joint only, already net of their own pre-tax deductions); coverage tier (self or family); expected total medical spending for the year; has a 3–6 month emergency fund (yes/no); has high-interest debt (yes/no); anyone depends on your income (yes/no); age; current savings.

**Offer:** employer, city, state (or OTHER plus a custom rate), salary, pay periods per year. Retirement: match tiers, default employee %, vesting (immediate / cliff N years / graded schedule), Roth available. Health plans: premium per year for your tier, deductible, coinsurance (your share after the deductible), out-of-pocket max, HSA-eligible, employer HSA deposit. The default plan is what you get if you elect nothing. Life: free basic coverage multiple, maximum supplemental multiple.

## Pay calculation (4B)

1. Section 125 deductions are the health premium plus the employee's HSA payroll contribution. They reduce income tax AND payroll tax.
2. A traditional 401(k) reduces income tax only. A Roth 401(k) reduces neither. Employee 401(k) dollars are capped at 24,500.
3. Federal wages = salary − traditional 401(k) − section 125.
4. Federal income tax attributed to this job = tax(federal wages + spouse wages − standard deduction) − tax(spouse wages − standard deduction). Both are floored at 0. This is the marginal method: the job's tax is what it adds to the household bill.
5. Payroll wages = salary − section 125. Social Security = 6.2% × min(payroll wages, 184,500). Medicare = 1.45% × payroll wages + 0.9% × (household wages above the threshold − spouse wages above the threshold).
6. State tax = state rate × federal wages. This simplification ignores state exemptions and credits; the Method page must say so.
7. Net pay = salary − employee 401(k) − premium − employee HSA − federal − Social Security − Medicare − state. Per paycheck = net ÷ pay periods.

## Employer money

- **Match tiers** are cumulative bands of pay. `[{rate:1, upToPct:3}, {rate:0.5, upToPct:5}]` means 100% on the first 3% of pay and 50% on the next 2%. The match is computed on the employee's actual (capped) contribution dollars.
- **Employer HSA deposit** counts only if the chosen plan is HSA-eligible.
- **Vesting:** report the vested % at years 0–6. The fixtures include `vestedPctByYear`.

## Bottom line

`bottomLine = net pay + savings after future tax − expected out-of-pocket medical costs`

Savings after future tax = (traditional 401(k) + employer match) × (1 − 15%) + Roth 401(k) + employee HSA + employer HSA. The UI label is "Your yearly bottom line", with an explanation available on the Method page.

## Health plans (7A slides 36–37)

- Out-of-pocket at spending s: s up to the deductible, then deductible + coinsurance × (s − deductible), capped at the out-of-pocket max.
- Plan cost at s = premium + out-of-pocket(s) − employer HSA deposit.
- **Dominated:** plan A is dominated if some other plan B costs ≤ A at every spending level and < A at some level. The curves are piecewise linear, so check every kink of every plan (0, each deductible, each point where out-of-pocket hits its max), plus one point beyond the last kink.
- **Recommendation:** never a dominated plan. With an emergency fund, pick the lowest cost at expected spending. Without one, pick the lowest worst-case cost (premium + out-of-pocket max − employer HSA), because a high deductible needs a cash cushion (7A slide 21). Ties go to the lower premium.

## Recommended elections (7B slide 43, funds hierarchy)

1. Always contribute at least enough to get the full match.
2. "Ready" means an emergency fund and no high-interest debt. If not ready, stop at the full match, with no HSA contribution, and the checklist says to pay down the debt and build the buffer first.
3. If ready: employee % = max(match cap %, ceil(15 − employer match % at the cap)). Dollars are capped at 24,500, and `hitsLimit401k` is true when the cap binds. HSA employee contribution = tier limit − employer deposit.
4. Employer defaults are a comparison, not a minimum recommendation. The suggested percentage may be lower when the target or debt/buffer priority calls for it. This is the monthly-plan milestone policy change.
5. Roth if offered and the federal marginal rate (under traditional elections) is ≤ 12%; otherwise traditional.

## Life insurance (7A slides 27–28), only when someone depends on your income

- L = present value of your pay to age 67 (growing annuity, g 5%, r 10%).
- W = L + the spouse's equivalent + current savings.
- Fraction to insure at markup m = max(0, 1 − (m/γ) ÷ (L/W)).
- Buy work coverage up to fraction(20%) × L: the free basic coverage first, then supplemental up to the plan maximum.
- Any individual policy only tops up to fraction(100%) × L, because those extra dollars cost the 100% markup.
- If nobody depends on you, the checklist says to keep the free coverage and skip buying more.
- Term, not whole life. If you buy a long-term policy, don't let it lapse (7A slides 24–26).

## Checklist ids (stable; the UI writes the words)

`raise-401k`, `unclaimed-match`, `pay-high-interest-debt`, `build-emergency-fund`, `switch-health-plan`, `default-plan-dominated`, `open-hsa`, `choose-roth` / `choose-traditional`, `life-insurance` / `skip-extra-life-insurance`, `check-w4` (always; over-withholding is an interest-free loan, 4B slide 20), `note-vesting-date` (if not immediate).

Order in the UI follows the funds hierarchy: match → debt → buffer → health plan → HSA → account type → life → W-4 → vesting.

## Lecture checks

`fixtures/lecture-checks.json` holds numbers printed on the slides. The TypeScript engine must reproduce them in a test named `lecture-checks`:

- 150,000 taxable joint → 22,424 tax (15% average).
- 211,400 joint → 35,932.
- 9,525 single → 952.50.
- Human capital of 100k over 35 years ≈ 1.6M.
- Life fraction 0.90 through work vs 0.48 individually.

## Monthly planning and custom elections (monthly-plan milestone)

The UI offers employer defaults, the suggested plan, and My plan. My plan starts from the viewed preset, stores elections independently per offer, and uses the same calculate() function for taxes, payroll, matching, and the annual bottom line. Basic annual contribution bounds apply; no new tax rates are introduced. Its comparisons and summaries use the active calculation. Custom summaries are local templates and do not extend the cloud contract.

Each offer has monthly living expenses, minimum debt payments, and additional cash savings. These start unknown, not zero. All must be explicitly entered (zero is valid) before reporting affordability. Monthly take-home is annual netPay / 12, regardless of paycheck frequency. The budget covers the selected job only; spouse wages still affect attributed tax but are not additional spending income.

If the user chooses HSA-funded eligible medical bills, hsaUsed = min(expectedOutOfPocket, employeeHsa + employerHsa); otherwise hsaUsed = 0. Retained HSA savings = employeeHsa + employerHsa - hsaUsed. Cash medical reserve = expectedOutOfPocket - hsaUsed. Monthly remaining = netPay / 12 - cash medical reserve / 12 - living expenses - minimum debt payments - additional cash savings. Payroll contributions and premiums are already in netPay. Employer deposits never become spending income. The annual bottom-line identity is unchanged by which account funds medical bills.

These are annual averages, not a bill calendar or a remaining-year payroll forecast. Supported basic 2026 limits assume full-year eligibility and no contributions allocated elsewhere. Catch-ups, contributions to other employers/accounts, existing HSA balances, and partial-year eligibility remain outside this milestone. Spending or contributions are adjusted by the user; an unaffordable suggestion is flagged, not automatically redistributed.

## Batch two: retirement components and accumulated vesting (approved policy)

Offers with `retirement.contributions` use the component model, including an explicit empty list. Existing match-only inputs keep their original output shape and whole-percent recommendation for compatibility. The independent reference for the new model is `harness/reference/retirement.py`; run it to regenerate `harness/fixtures/retirement-expected.json`. These generated fixtures contain fictional cases and must not be edited by hand. The old `engine.py` and legacy golden files remain unchanged because their input contract and results are unchanged.

A component is fixed, matching, or discretionary, with its own confirmed eligibility, compensation basis, vesting, prior service history, and source-term links. Unknown eligibility or eligible compensation is not zero: it is excluded from the known baseline with an explicit limitation. Ineligibility is an explicit zero. Contributions use base salary or a separately confirmed eligible annual compensation amount, capped at $360,000 for 2026. Eligible compensation beyond modeled base salary creates a partial estimate because bonus cash flows are not yet included.

Fixed funding = compensation × fixed rate + flat annual dollars + max(0, compensation − threshold) × additional rate. The threshold can be the 2026 Social Security wage base or a confirmed dollar amount. Each match uses its own cumulative bands of compensation and the employee's actual contribution dollars. A discretionary percentage or dollar interval remains a range; neither its minimum, midpoint nor maximum enters baseline savings or the 15% target.

For component offers, first seek all matching, then (when ready) the smallest employee contribution that reaches 15% of base salary with fixed funding and earned matching. Round up to the specified payroll increment (default illustration 0.01 percentage points). Stop at the regular employee limit of $24,500 and combined annual additions limit of the lesser of $72,000 or modeled salary. If the increment would exceed a limit, round down and show the savings/full-match shortfall. No catch-ups, other plans, or after-tax employee contributions. Invalid baseline allocations are rejected, not arbitrarily clipped. If a discretionary interval breaches the additions limit, its available upper bound and allocation remain unknown; quoted component ranges remain inspectable.

Baseline employer funding enters retirement savings and the bottom line after the same assumed 15% withdrawal tax. It never enters take-home cash. Monthly retirement savings include employee dollars plus all baseline employer funding. The annual estimate assumes the employer funding is retained; the departure projection shows forfeiture risk separately.

Vesting projections repeat annual funding for 1, 2, and 3 years at constant salary/elections, current limits, and no growth. New funded amount = annual funding × years, with kept and at-risk amounts computed on the entire accumulated employer amount. Each component has its own schedule; discretionary funding carries its interval through the projection. The scenario assumes each year's eligibility conditions are satisfied as confirmed in the editor and that annual deposits have been credited before departure. Actual deposit timing, partial years, and calendar-year service are deferred to the timing batch.

For new hires, service starts at zero. Rehire inputs are prior vested percentage, credited service years, whether prior vesting applies to new funding, and optional existing employer-funded balance. Prior percentage does not imply years of service. If prior vesting applies, vested percent = max(prior vested percent, schedule at credited service plus qualifying future years). If it does not apply to new funding, new funding uses only additional service; the prior balance still uses its prior history. Unknown history produces unknown retained/forfeited values, not zero. Immediate vesting remains 100%. Prior balance risk is separate from new funding; omitted balances remain unknown. Employee contributions are always vested and never enter forfeiture totals.

Confirmation bindings are attached locally only to terms actually represented by confirmed components. Unsupported terms, unresolved eligibility, rehire rules, start dates, and per-paycheck matching/true-up assumptions retain their notices. Component summaries format engine outputs locally and do not extend the legacy AI endpoint contract.

Primary sources for 2026 bounds and vesting: [IRS retirement contribution limits](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits), [IRS vesting](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-vesting).
