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
| Tax rate in retirement                   | Editable combined withdrawal-tax assumption, initially 15%                                                     | 7B slide 7; batch-four policy      |
| Roth comparison                          | Current income-tax savings / employee contribution = break-even future combined rate                           | 7B slides 7, 40; batch-four policy |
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
6. State tax uses the existing 2026 state schedule, modeled deductions/exemptions/credits and contribution addbacks in `stateTax.ts`. The legacy fixture oracle covers Illinois's lecture flat rate, zero-tax states and OTHER's entered flat rate. Manual local tax follows batch four below.
7. Net pay = salary − employee 401(k) − premium − employee HSA − federal − Social Security − Medicare − state − manual county/city tax. Per paycheck = net ÷ pay periods.

## Employer money

- **Match tiers** are cumulative bands of pay. `[{rate:1, upToPct:3}, {rate:0.5, upToPct:5}]` means 100% on the first 3% of pay and 50% on the next 2%. The match is computed on the employee's actual (capped) contribution dollars.
- **Employer HSA deposit** counts only if the chosen plan is HSA-eligible.
- **Vesting:** report the vested % at years 0–6. The fixtures include `vestedPctByYear`.

## Bottom line

`bottomLine = net pay + savings after future tax − expected out-of-pocket medical costs`

Savings after future tax = (traditional 401(k) + baseline employer retirement funding) × (1 − assumed combined retirement tax rate) + Roth 401(k) + employee HSA + employer HSA. The assumption is editable, initially 15%. The UI label is "Your yearly bottom line", with an explanation available on the Method page.

## Health plans (7A slides 36–37)

- Out-of-pocket at spending s: s up to the deductible, then deductible + coinsurance × (s − deductible), capped at the out-of-pocket max.
- Plan cost at s = premium + out-of-pocket(s) − employer HSA deposit.
- **Dominated:** plan A is dominated if some other plan B costs ≤ A at every spending level and < A at some level. The curves are piecewise linear, so check every kink of every plan (0, each deductible, each point where out-of-pocket hits its max), plus one point beyond the last kink.
- **Recommendation:** never a dominated plan. With an emergency fund, pick the lowest cost at expected spending. Without one, pick the lowest worst-case cost (premium + highest reachable modeled payment − employer HSA), because a high deductible needs a cash cushion (7A slide 21). Ties go to the lower premium.

Batch-five correction: the worst case uses the highest reachable out-of-pocket payment. At 0% coinsurance this is min(deductible, out-of-pocket max), rather than an unreachable cap. The same correction is in the Python reference. Plan-cost comparisons are before tax effects under active elections and the covered in-network deductible/coinsurance model; unsupported copays, networks and HRA rules retain their existing limitations.

## Batch five: medical spending scenarios and crossover ranges

The shared spending controls in About you and Health plan costs patch the existing `expectedMedicalSpend` value. Presets are illustrative annual covered bills before insurance: healthy year $500, a few visits $2,000, bad year $20,000, or a custom nonnegative safe whole-dollar amount. The initial $2,000 and loaded custom values are preserved. A preset is not a forecast, an out-of-pocket amount, or a guarantee of reaching the worst case. Both offers use the same spending needs for the selected coverage tier. Preset changes recompute suggestions, actual medical costs, monthly cash reserves and offer totals; My plan retains its explicitly selected health plan and contribution settings. Waived/uninsured/outside/unknown defaults keep their existing treatment. Coverage requiring document re-confirmation does not show an unconfirmed plan comparison.

The engine analytically partitions each linear cost segment at pairwise intersections, then finds the lowest-cost set across every plan. Returned ranges are merged when the winning set is unchanged, retain unbounded final ranges, tied intervals and isolated point ties, and ignore crossings above a cheaper third plan. Calculations use unrounded costs; display boundaries are approximate. Numerical duplicates within 1e-7 spending dollars or floating-point precision are merged. Lowest-cost ties use 1e-7 cost dollars. Suggested-plan tie breaking and the emergency-fund worst-case policy stay separate from the all-plan minimum sets.

Every confirmed modeled plan remains in the chart and visible cost table, which reports current cost, lowest-cost ties, suggested status and reachable modeled maximum. Three-preset summaries and spending-range lists use the same engine helpers. Three-plus-plan charts reserve a separate text band and grow vertically; long names wrap without dropping plans. Current-cost dot labels yield to the visible table for three-plus plans to avoid collisions. Two-plan charts retain their direct values. Dominance statements identify an actually dominating counterpart and say never dearer plus cheaper somewhere, rather than asserting strict superiority at every point.

The independent fictional reference `harness/reference/health_comparison.py` uses exact fractions and per-plan inequality intersection to generate `harness/fixtures/health-comparison-expected.json`. It covers repeated crossings, a cheaper third plan, tied intervals/points/touches, zero coinsurance, unreachable caps, deposits, fractional boundaries and varied three-to-six-plan sets. Never hand-edit generated goldens. Browser checks exercise six long-name plans and verify real SVG label bounds and overlap. No personal documents, gateway contracts, tax-year or start-date changes are part of this batch.

## Recommended elections (7B slide 43, funds hierarchy)

1. Always contribute at least enough to get the full match.
2. "Ready" means an emergency fund and no high-interest debt. If not ready, stop at the full match, with no HSA contribution, and the checklist says to pay down the debt and build the buffer first.
3. If ready: employee % = max(match cap %, ceil(15 − employer match % at the cap)). Dollars are capped at 24,500, and `hitsLimit401k` is true when the cap binds. HSA employee contribution = tier limit − employer deposit.
4. Employer defaults are a comparison, not a minimum recommendation. The suggested percentage may be lower when the target or debt/buffer priority calls for it. This is the monthly-plan milestone policy change.
5. Account type is conditional on the editable future combined tax assumption. Current tax relief is the actual modeled tax difference on the entire employee contribution, under traditional versus Roth treatment. Divide relief by the contribution for the break-even future rate. Suggest Roth when available and the assumed future rate is higher; otherwise traditional (including ties). See batch four for the employee-only equal-cash-cost illustration and caveats.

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

Baseline employer funding enters retirement savings and the bottom line after the same editable assumed combined withdrawal tax (initially 15%). It never enters take-home cash. Monthly retirement savings include employee dollars plus all baseline employer funding. The annual estimate assumes the employer funding is retained; the departure projection shows forfeiture risk separately.

Vesting projections repeat annual funding for 1, 2, and 3 years at constant salary/elections, current limits, and no growth. New funded amount = annual funding × years, with kept and at-risk amounts computed on the entire accumulated employer amount. Each component has its own schedule; discretionary funding carries its interval through the projection. The scenario assumes each year's eligibility conditions are satisfied as confirmed in the editor and that annual deposits have been credited before departure. Actual deposit timing, partial years, and calendar-year service are deferred to the timing batch.

For new hires, service starts at zero. Rehire inputs are prior vested percentage, credited service years, whether prior vesting applies to new funding, and optional existing employer-funded balance. Prior percentage does not imply years of service. If prior vesting applies, vested percent = max(prior vested percent, schedule at credited service plus qualifying future years). If it does not apply to new funding, new funding uses only additional service; the prior balance still uses its prior history. Unknown history produces unknown retained/forfeited values, not zero. Immediate vesting remains 100%. Prior balance risk is separate from new funding; omitted balances remain unknown. Employee contributions are always vested and never enter forfeiture totals.

Confirmation bindings are attached locally only to terms actually represented by confirmed components. Unsupported terms, unresolved eligibility, rehire rules, start dates, and per-paycheck matching/true-up assumptions retain their notices. Component summaries format engine outputs locally and do not extend the legacy AI endpoint contract.

Primary sources for 2026 bounds and vesting: [IRS retirement contribution limits](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits), [IRS vesting](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-vesting).

## Batch three: bonuses and employer defaults (approved revised scope)

The app retains its single supported 2026 tax table and ongoing full-year comparison. There is no calendar start-date or multiyear tax model. Relative waiting periods describe initial versus ongoing elections; annual totals do not prorate the transition. Selected joining payments form a separate annualized package illustration and are never described as an exact first-calendar-year forecast.

Bonuses are distinct records with amount (dollars or percent of base salary), one-time/annual frequency, guarantee, eligibility, selected status, award label, payment wording, conditions, repayment terms, employee contribution rate/eligibility, payment relative to automatic enrollment, and employer-component eligibility/matching methods. Guarantee or eligibility unknown excludes the selected award with an explicit issue. At-risk awards start excluded. Alternative performance-year awards for the same program cannot be summed into one annual illustration. Guaranteed signing cash is added once when the joining-payment comparison is selected.

Salary plus selected bonus wages use the existing federal/state/FICA calculation. There is no separate flat final bonus tax rate or withholding simulation. Salary contributions and bonus contributions share the basic employee and combined annual additions limits. An allocation that exceeds a limit is rejected, not clipped in an invented payment order. Bonus employee eligibility and employer eligibility are separate. Before automatic enrollment, default bonus deferrals are zero; after confirmed enrollment they use the default salary rate. Unknown ordering is flagged. Explicit user bonus deferrals apply to the elected scenario only.

Employer fixed/threshold and percentage discretionary funding use base eligible compensation plus confirmed eligible bonuses, subject to the compensation cap; flat dollar contributions are not repeated per bonus. Retirement editor eligible compensation excludes these separately modeled bonuses. Confirmed per-payment bonus matches use bonus compensation and the bonus's actual contribution. Confirmed annual true-ups use aggregate eligible compensation and contributions, less base funding already counted. Unknown eligibility or match/true-up methods exclude unconfirmed extra funding and preserve an unknown range. Mixed methods for one component require clarification. When the compensation cap binds and salary/bonus allocation affects per-payment matching, that component stays unknown and is excluded from the known funding baseline until confirmed. The 15% salary savings target remains based on base salary; elected bonus savings are additional.

Normal annual funding repeats in 1/2/3-year vesting projections. Selected one-time employer funding is added once in year one under the stated annual illustration, with the same component schedule and service assumptions. Actual payment/departure timing and clawback cash flows are not simulated. Repayment conditions remain visible. Bonus cash never enters regular monthly affordability: regular net pay is calculated on salary alone, with the bonus's incremental annual net pay shown separately. Per-paycheck stubs use salary-only results and show bonus information separately.

Employer default medical election is enrolled/waived/unknown. Waived coverage has no employer premium or HSA deposit. If the user confirms being uninsured, all modeled medical spending is self-pay with no coverage cap. If covered elsewhere, use the user's annual outside premiums plus medical bills without assuming a tax deduction. Unknown outside costs hide the total and prevent an affordability verdict. Unknown core elections hide dependent cash results and prevent an automatic comparison winner; suggested elections can still be inspected.

HSA activation is independent of employee dollars. An active $0 election receives a documented employer deposit when the plan requires activation. Inactive forfeits it when required; a documented unconditional deposit can remain. Unknown requirements/activation exclude unconfirmed funding and flag the comparison. Health-plan curves show active elections, with actual no-action funding compared separately. Dental/vision defaults are callouts, with their cost/value still outside totals.

The independent reference is `harness/reference/bonuses_defaults.py`, generating `harness/fixtures/bonus-defaults-expected.json` from varied fictional inputs. It uses the Python tax/retirement references and consistent cent rounding. Never hand-edit golden outputs. Source evidence, manual overrides, unresolved fields, and intentional selections remain distinct. Gateway contracts and no-login handlers remain unchanged.

Primary sources: [IRS wages and bonuses](https://www.irs.gov/publications/p15), [IRS taxable income](https://www.irs.gov/publications/p525).

## Batch four: manual local tax, shared tax effects, and Roth comparison

Approved scope: county/city tax is manually entered per offer, never extracted from documents. No jurisdiction database, residence/address extraction, or automatic tax-year/start-date selection is added. Existing 2026 state/federal parameters and the annualized illustration remain in use. The selected state still drives the single-state estimate; cross-state returns remain outside scope.

An optional manual local estimate has a 0–15% rate and a confirmed income base: state taxable income (after modeled exclusions/deductions/exemptions), federal wages (after payroll exclusions, before the standard deduction), payroll wages (before 401(k), after premium/payroll HSA), or gross wages. Blank explicitly excludes local tax; entered zero explicitly confirms none. Input precision is retained. State-taxable local tax on a joint return is rate times the increase in household state taxable income attributable to the job. OTHER uses wages without a state deduction. A combined effective local rate is entered after any applicable workplace/residence credits; no local graduated brackets or credits are computed automatically. Local tax is a separate stub row and enters net pay, selected bonuses, regular monthly cash and all bottom lines through the same unrounded tax function.

The raise illustration adds $1,000 of wages with contribution dollars, premiums, HSA and all other compensation fixed. It recomputes federal, state, local, Social Security and Medicare taxes across brackets, phase-outs and caps. The stated combined rate is the effective rate on those extra dollars. HSA savings compare identical wages and deductions with versus without the actual payroll HSA contribution, including state addbacks and applicable payroll caps. Traditional 401(k) relief excludes FICA because both treatments pay the same payroll taxes. The federal bracket chart remains explicitly federal-only.

The adjustable retirement tax assumption (0–100%, default 15%) means combined federal/state/local income tax on retirement withdrawals, not payroll tax or a forecast. Every traditional employee and baseline employer retirement dollar uses this assumption in after-tax savings and bottom lines. My plan preserves an explicitly chosen account type when the assumption changes. Suggested account type uses the selected bonus scenario and current whole-contribution tax relief instead of the removed federal-only 12% rule. Ties use traditional. The original fictional Chicago new-grad offer now conditionally uses traditional: 12% federal plus 4.95% state relief exceeds the initial 15% future assumption. This approved product-policy change is regenerated in the legacy Python fixtures.

Roth panel: compare the same employee contribution under both tax treatments, show actual current tax relief and break-even future combined rate (relief/contribution), and offer an employee-only equal-take-home-cost illustration. If traditional contribution is C and relief is S, current cash cost and equal-cost Roth contribution are C−S; traditional withdrawal value before growth is C×(1−future rate), versus Roth C−S. Equal growth cancels. This assumes qualified withdrawals and excludes employer contributions and taxes on outside investments. Reducing the Roth contribution can reduce matching; users should preserve the full match, and actual plans still use their actual elected contribution dollars. Age/income-growth guidance is qualitative. A zero contribution has no break-even rate. No-Roth plans remain traditional.

New math uses independent fictional goldens from `harness/reference/tax_roth.py`, including all four local bases, federal bracket crossings, state addbacks/exemption phase-outs, joint households, payroll thresholds, and future-rate/tax-treatment cases. Fixtures must be regenerated, never hand-edited. Extended summaries stay local rather than changing the legacy Gateway contract.

Primary sources: [IRS 401(k) tax treatment](https://www.irs.gov/taxtopics/tc424), [IRS HSA treatment](https://www.irs.gov/publications/p969). Existing state parameters and their documented approximations remain those in `stateTax.ts`.
