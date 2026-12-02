# Offer Decoder

Offer Decoder compares two job offers after taxes and benefits. It then tells a new hire exactly what to elect on day one.

Salary alone doesn't decide which offer is worth more. Taxes, the health plan, the 401(k) match, and vesting all change the answer, and so do the elections you make in your first week. Defaults often leave money on the table. The site lays each offer out as a pay stub printed on security paper. When you choose **Suggested plan** or **My plan**, it strikes through every amount that changes and writes the new amount beside it.

This is a final project for a personal finance course (Pascal Noel, Personal Finance). The core rules follow three lectures: Taxes (4B), Insurance (7A), and Retirement (7B). State-tax parameters and expanded contribution limits also use the sources identified in the Method page and finance specification.

The project was built with [Lovable](https://lovable.dev/projects/1924fbbb-4710-479b-be90-b55f8a3775fc), and commits to `main` sync back to the Lovable editor.

## What's on the site

- **`/`, the decoder** (the whole product on one page):
  - **The header row:**
    - a sample picker with six cases
    - an Annual / Per paycheck toggle
    - the contribution selector: Employer defaults, Suggested plan, and My plan
  - **About you:** filing status, spouse's wages, coverage tier, medical-spending presets or a custom amount, assumed future retirement tax rate, emergency fund, high-interest debt, dependents, age, and savings.
  - **Two stubs:** every line from gross pay to net pay, confirmed fixed and matching employer retirement funding, separate discretionary ranges, bonuses, and the HSA deposit, expected medical bills, and "Your yearly bottom line".
    - Each stub can be edited by hand, or filled from a real offer letter: paste its text, or drop the letter as a PDF, Word (.docx), or .txt file.
  - **The memo line:** which offer wins and by how much. When electing correctly flips the winner, it says that too. A plain-English summary sits under it.
  - **The checklist:** what to elect at each employer, in the order of the lecture's funds hierarchy.
  - **Why these elections:** panels with hand-built SVG charts:
    - health plan costs
    - all employer retirement contributions and vesting
    - life insurance (shown only when someone depends on your income)
    - combined marginal tax and the Roth/traditional comparison
- **`/method`:** every rule in plain language, the 2026 constants with the lecture slide each came from, and what the site simplifies or leaves out.

### Enter one offer or compare two

1. In **About you**, choose employee-only or family coverage. Health-plan amounts must match this tier.
2. On a stub, choose **Upload documents**. Add the offer letter and, optionally, a separate benefits guide. Each input accepts pasted text, PDF, Word (.docx), or .txt. Replacing one document preserves the other.
3. Choose **Fill from documents**. Files are read in your browser; only their extracted text is sent to the reader on this action. The combined request, including its document envelope, must fit within 400,000 characters. Longer documents are read in overlapping sections and reconciled for review. The reader covers every section; documents above the upload limit need the applicable benefits pages. There is no silent truncation.
4. Review **Check extracted terms**. Every benefit category is listed as found, explicitly none, not found, or needing clarification. Medical plans remain visible when individual fields are missing. Expand terms to inspect document excerpts and PDF page references, correct values, and select the applicable premium when coverage or incentive conditions differ. Complete the calculator fields, check the confirmation box, and choose **Confirm terms and calculate**. Missing information is not treated as zero.
5. Read the result for this offer. A second offer is optional; add it to compare. **Fill in offer** and **Edit offer** always allow manual entry, even without the AI connection.

The result distinguishes **Net pay** (take-home cash), **Savings in your name, after future tax** (retirement/HSA savings), expected medical bills, and **Your yearly bottom line**. The last amount is an estimate: net pay + savings after assumed future tax - expected medical bills. It includes savings, uses the editable future combined tax assumption (initially 15%) on traditional retirement dollars, and assumes the displayed employer baseline funding is retained. Vesting projections show money at risk separately. It is not cash available to spend. Per-paycheck totals average these annual values; they are not paycheck deposits.

One offer gets a fixed, immediate plain-English summary from engine numbers. Eligible legacy two-offer comparisons retain an optional AI summary for defaults and suggestions. Comparisons with expanded inputs use local templates so every value comes from the active calculation. My plan uses an immediate local summary for either one or two offers; its custom settings are never sent under a misleading legacy AI mode.

Try **Try two sample documents** in the upload panel for a fictional Northfield letter and separate benefits guide. The offline sample reader handles this pair and the existing three letters. These samples quote employee-only benefits; family costs are left for manual entry. Arbitrary documents require the configured Lovable Cloud reader. Without the public cloud settings, the local preview clearly labels itself demo mode. Scanned or password-protected PDFs and old Word .doc files need pasted text or manual entry.

**Try complete benefits example** opens a fictional case with two medical plans, conditional premiums, fixed/matching/discretionary retirement contributions, an ESPP, separate bonus years, and prior-service conditions. This exact-match offline demonstration is separate from real-document AI. The older bundled samples and older deployed readers are explicitly labeled as lacking the expanded checklist and page evidence.

The expanded review captures fixed and discretionary retirement contributions, bonuses, ESPP, HRA, and other benefits. Confirmed retirement components, bonuses, vesting history, and no-action defaults have calculator inputs; ESPP, HRA reimbursement, copays, and unsupported conditions remain recorded exclusions. These stay recorded alongside the offer, with original source evidence and separate manual corrections. **Partial estimate** identifies benefits and conditions excluded from the totals; the memo and summary withhold a definitive winner. Exact start-date proration and automatic tax-year selection were deliberately deferred. Reopening an offer preserves its review; clearing offers or loading samples clears review metadata. Changing coverage requires another review of the applicable source terms.

Offers and document drafts are held in memory; refreshing the page clears them. Original document files are not stored by this app. Text sent for extraction is processed by the configured cloud service.

### Build a monthly plan

1. Save an offer or load a sample. Select **Employer defaults**, **Suggested plan**, or **My plan**. My plan initially copies the viewed settings and retains your edits when you switch away and back.
2. Under **Your monthly plan**, choose the offer. Customize its health plan, 401(k) percentage, traditional/Roth treatment, and yearly payroll HSA contribution. The stub, annual comparison, tax panel, and local summary use the same active calculation.
3. Enter monthly living expenses, minimum debt payments, and additional cash savings. Blank is unknown; enter 0 for none. Exclude payroll deductions and medical bills from living expenses. Monthly take-home is annual net pay / 12, including for biweekly jobs. The budget covers this job's income; spouse wages affect taxes only.
4. Optionally use this year's HSA contributions for expected eligible medical bills. The cash medical reserve falls by the amount used and retained HSA savings fall by the same amount. Employer deposits stay separate from spending income. Without this option the budget assumes medical bills are paid from cash and HSA contributions stay saved.
5. Read **Monthly amount remaining** or **Monthly shortfall** and adjust your choices. Suggestions start from the existing 15% retirement target including confirmed fixed employer funding and earned matches, plus HSA contributions when eligible. The employer's default percentage is no longer a recommendation floor. The app checks affordability and leaves adjustments to you.

Budgets and contribution choices are independent per offer and held in memory. Loading a sample or clearing offers clears planning drafts. Editing offer details or changing coverage resets custom elections with a visible explanation; same-offer edits keep the monthly expenses. The checklist and health/match charts describe the suggested plan, while the tax panel follows the active settings.

This is a 2026 annualized estimate using basic contribution limits, full-year HSA eligibility, and no contributions allocated elsewhere. Age-based catch-ups, existing HSA balances, other-employer contributions, partial-year eligibility, and deposit/bill timing are not modeled. Payroll deductions are counted once. An HSA payment changes cash versus retained savings, not the annual bottom-line identity.

### The six samples

| Sample                                                       | Offers                                                    | What it shows                                                                                                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same job, two cities: the default trap                       | Northfield Health (Chicago) vs Lakeshore Systems (Austin) | Austin wins on the defaults. Elect correctly and Chicago wins.                                                                                        |
| New grad with credit card debt                               | Cascade Robotics vs Prairie Analytics                     | Not ready to save past the match, so take the match and pay down debt first. Compare current tax relief with an adjustable retirement tax assumption. |
| Married, two kids, high income                               | Harbor Capital vs Evergreen Cloud                         | Joint filing, family HSA, the 401(k) limit, and life insurance.                                                                                       |
| Two Chicago offers: the university staff default             | Midway University vs Lakeview Hospital                    | The second flip: Midway's default contribution gets only half of its generous match, so Lakeview wins until you elect correctly.                      |
| When the low-deductible plan is not dominated                | Brightline Software vs Music Row Media                    | The health plan curves cross, so expected spending decides.                                                                                           |
| One income, spouse at home, one kid: how much life insurance | Summit Logistics vs Riverbend Credit Union                | Term life coverage through work first, then a top-up on your own.                                                                                     |

## Lecture-to-feature mapping

| Lecture                    | Rule                                                                                                                    | Where it shows up                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 4B Taxes, slide 7          | 2026 federal brackets, single and joint                                                                                 | Federal income tax on each stub; the combined marginal tax and the Roth/traditional comparison panel       |
| 4B, slide 17               | Standard deduction                                                                                                      | Taxable income rows in the tax panel                                                                       |
| 4B, slide 6                | Social Security 6.2% to the wage base; Medicare 1.45% plus 0.9% above the threshold                                     | Social Security and Medicare lines                                                                         |
| Not from the lectures      | 2026 state income tax for all 50 states and DC (Tax Foundation); Illinois keeps the lecture's flat 4.95%                | The state income tax line on each stub (`src/lib/engine/stateTax.ts`)                                      |
| 4B                         | Section 125: premiums and HSA payroll dollars avoid income and payroll tax; a traditional 401(k) avoids income tax only | Every tax line; the gap between the default and recommended stubs                                          |
| 4B                         | Marginal method: a job's tax is what it adds to the household's bill                                                    | Federal tax on a joint return with spouse's wages; the tax panel's last row                                |
| 4B, slide 20               | Over-withholding is an interest-free loan to the government                                                             | The `check-w4` checklist item                                                                              |
| 4B slide 47, 7A slide 36   | HSA limits: $4,400 self, $8,750 family, employer deposit included                                                       | The HSA election and the `open-hsa` item                                                                   |
| 7A Insurance, slides 36–37 | Plan cost = premium + out-of-pocket − employer HSA; dominated plans                                                     | The health plan costs chart; the "Dominated plan" stamp; `switch-health-plan` and `default-plan-dominated` |
| 7A, slide 21               | With no emergency fund, choose on worst-case cost                                                                       | The plan recommendation when "Emergency fund" is No                                                        |
| 7A, slides 27–28           | Human capital (5% growth, 10% discount, to 67); fraction to insure at γ = 3 with a 20% work and 100% individual markup  | The life insurance panel and its sliders; the `life-insurance` item                                        |
| 7A, slides 24–26           | Term, not whole life; don't let a policy lapse                                                                          | Life insurance checklist wording                                                                           |
| 7B Retirement, slide 43    | Funds hierarchy: full match, then debt and buffer, then save more                                                       | The recommended elections and the checklist order                                                          |
| 7B, slides 24, 49          | Save 15% of pay, employee plus employer                                                                                 | The recommended 401(k) %                                                                                   |
| 7B, slide 33               | 401(k) employee limit $24,500                                                                                           | The contribution cap                                                                                       |
| 7B, slide 40               | Compare combined current contribution tax relief with the assumed withdrawal tax rate                                   | Roth/traditional comparison and conditional checklist guidance                                             |
| 7B, slide 7                | Initial 15% tax rate in retirement, editable                                                                            | "Savings in your name, after future tax" and the bottom line                                               |
| 7B                         | Match tiers and vesting schedules                                                                                       | The match chart, "Match not claimed" stamp, vesting timeline, and `note-vesting-date`                      |

The full rules are in [`harness/FINANCE_SPEC.md`](harness/FINANCE_SPEC.md), and the site explains them on `/method`.

## How it's built

- **Framework:** TanStack Start (React 19, file-based routes in `src/routes/`) on Vite, with Tailwind. The visual direction and its rules are in [`harness/DESIGN.md`](harness/DESIGN.md).
- **Engine:** `src/lib/engine/` is pure TypeScript with no React. It covers taxes, health plans, retirement, life insurance, recommended elections, and the checklist ids. `runCase()` in `src/lib/engine/index.ts` runs a whole comparison. Components only format what the engine returns.
- **Test oracle:** `harness/reference/engine.py` implements the spec and generated `harness/fixtures/expected.json`. The TypeScript engine must match every field of all 6 cases (12 offers) to within $1, and a `lecture-checks` test reproduces numbers printed on the slides.
- **State:** one reducer in `src/state/` holds the profile, both offers, the election mode, and the chosen sample.
- **AI:** `src/lib/ai/` has an `AIClient` interface, with a mock client and an HTTP client. `supabase/functions/` holds two Lovable Cloud edge functions, `decode-offer` (reads documents) and `explain-stub` (writes a comparison summary). Extraction calls `anthropic/claude-opus-5`; the legacy summary writer calls `anthropic/claude-sonnet-5`, through the Lovable AI Gateway (`@lovable.dev/ai-gateway`). The model only copies values from documents and words numbers the engine already computed, and every answer is checked against a schema twice, in the function and in the browser.
- **Document intake:** `src/lib/offerDocuments.ts` re-exports a shared, versioned document envelope from `supabase/functions/_shared/offerDocuments.ts`. The endpoint keeps its `{text}` contract and accepts old plain-letter requests. Coverage metadata is parsed separately from the untrusted source text.
- **Letter files:** `src/lib/letterFile.ts` turns PDF (pdf.js) and Word .docx (mammoth) files into text in the browser. Both libraries load only when a file is dropped, so they stay out of the page bundle.

## Run it locally

You need Node.js 20 or newer. Lovable uses bun (`bun.lock`). Locally, npm works too, but don't commit a `package-lock.json`.

```sh
npm install
npm run dev
```

Then open the address Vite prints. Lovable's committed `.env` contains public browser connection values. Local overrides belong in ignored `.env.local`. Without connection values, the AI features use the mock (see below). To use the real reader locally, copy `.env.example` to `.env.local` and fill in the project's `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from Lovable (**Cloud → Settings**). Neither is a secret.

### Test and check

| Command                                                   | What it does                                                                                                                                 |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify`                                          | Typecheck, lint, unit tests, and a production build. It must pass before every commit.                                                       |
| `npm test`                                                | Unit and component tests (Vitest with jsdom), including the fixture and lecture checks                                                       |
| `npm run shots`                                           | Builds, serves the build, and saves screenshots at 375, 768, and 1280 px into `harness/shots/latest/`                                        |
| `npm run a11y`                                            | Runs axe on the main views and states, plus a keyboard walk. Prints serious and critical counts.                                             |
| `npm run responsive`                                      | Checks for sideways scroll, clipped text, and text over the perforation at 375, 768, and 1024 px                                             |
| `npm run evaluate:reader -- --dry-run --include-held-out` | Validates the frozen fictional evaluation corpus without model calls.                                                                        |
| `npm run evaluate:reader`                                 | Runs calibration scenarios against the configured, deployed expanded reader; uses AI credits. Add `-- --include-held-out` only after tuning. |

`shots`, `a11y`, and `responsive` need Playwright's Chromium once: `npx playwright install chromium`.

## What is mocked

All the money math runs in the engine, in the browser, on every path. Only the two AI features have a mock.

| Feature               | Without Lovable Cloud (mock)                                                                                                                                                   | With Lovable AI connected (the published site)                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Upload documents**  | A deterministic sample reader handles the three sample letters (`src/data/letters/`) and the split Northfield pair (`src/data/documents/`). Other employers need manual entry. | Reads offer and benefits text from pasted content, .txt, PDF, or Word files, with `anthropic/claude-opus-5` through the Lovable AI Gateway. It copies only the values the documents state and marks the rest missing. |
| **One-offer summary** | A fixed template words the engine's numbers immediately.                                                                                                                       | The same fixed template; no model call.                                                                                                                                                                               |
| **Two-offer summary** | A fixed template words the engine's numbers.                                                                                                                                   | Legacy preset comparisons can request a model summary using exact engine figure references; expanded/custom comparisons use local templates.                                                                          |

The browser picks the client in `src/lib/ai/index.ts`. It uses the HTTP client when `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_ANON_KEY`) are in the build, and the mock otherwise. See `.env.example` for the names, which are placeholders only.

The site uses no image files. It draws an SVG favicon and the guilloché background in code. [`IMAGE_PROMPTS.md`](IMAGE_PROMPTS.md) has prompts in case you ever want a share card or app icon. Drop the file into `public/` and rebuild.

## Connect the AI

It's already connected on the live site. Both edge functions call the Lovable AI Gateway with `LOVABLE_API_KEY`, which Lovable creates and manages, and usage comes out of the workspace's Lovable AI credits. There's no separate AI key to add. [`docs/AI_SETUP_LOVABLE.md`](docs/AI_SETUP_LOVABLE.md) covers:

- how the functions and gateway are set up
- how to confirm it works
- troubleshooting, including running out of credits

The key is read only inside the edge functions and never reaches the browser. Don't put it in the repo or in `.env` files. Each letter read and each summary uses a little of the workspace's credits. When they run out, both features say so, and the rest of the site keeps working.

## Simplifications

These are also listed on `/method`:

- Head of household isn't supported. The lectures don't give its standard deduction.
- State tax uses each state's 2026 brackets, standard deduction, exemptions, and exemption credits for all 50 states and DC, from the Tax Foundation's [2026 table](https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/), including the phase-outs its footnotes spell out. Like federal tax, a joint return counts what the job adds to the household's state bill. County/city tax is an optional manually entered flat rate per offer, with an explicit tax base. Blank means excluded; enter 0 when none applies. The app does not infer residence or extract a local rate from documents. Dependents and other state credits, New York and Connecticut recapture at high incomes, and state payroll taxes are excluded. Illinois keeps the lecture's flat 4.95% of wages. For a job outside the 50 states and DC, choose "Somewhere else (flat rate)" and type a rate.
- The HSA catch-up and the imputed income on group life coverage are ignored.
- Traditional retirement savings and employer funding use the editable assumed future combined income-tax rate, initially 15%. The Roth/traditional panel shows break-even and equal-cash-cost comparisons.

## Repository map

| Path                                  | What's there                                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `src/lib/engine/`                     | The finance engine and its tests                                                                          |
| `src/lib/ai/`                         | AI client interface, mock, HTTP client, and validation                                                    |
| `src/lib/letterFile.ts`               | PDF, Word, and .txt letter files to text, in the browser                                                  |
| `src/components/decoder/`             | Header, About you, stubs, editor, letter reader, memo, summary, checklist                                 |
| `src/components/why/`                 | The "Why these elections" panels and their SVG charts                                                     |
| `src/components/stub/`                | Pay-stub primitives: stub shell, perforation, amounts, stamp, guilloché                                   |
| `src/components/method/`              | The Method page                                                                                           |
| `src/data/`                           | Original sample cases and letters from `harness/fixtures/`, plus a split document demo                    |
| `supabase/functions/`                 | The `decode-offer` and `explain-stub` edge functions (Lovable AI Gateway)                                 |
| `src/integrations/`, `src/generated/` | Lovable Cloud and gateway code that Lovable generates. Don't edit it by hand.                             |
| `docs/`                               | `AI_SETUP_LOVABLE.md`: connection and deployment; `FINAL_REVIEW.md`: acceptance results and release gates |
| `scripts/`                            | Screenshot, accessibility, and responsive checks                                                          |
| `harness/`                            | The spec, design rules, fixtures, and the overnight build log                                             |

### Long-document AI reader

The reader handles long documents, up to 400,000 characters in total, by reading them in overlapping sections. The offer is read first so an unambiguous pay frequency can be used to annualize benefits premiums. The guide is read with overlapping sections and at most three model calls in flight. A final pass reconciles candidates; contradictions and unsupported values are left for manual review. Nothing is silently truncated. Long reads can take a couple of minutes and use multiple gateway calls.

The live service supports the legacy reader. Expanded checklist extraction still needs the reviewed function deployed. Local copies use the public settings described under "Frontend connection" in [the AI setup guide](docs/AI_SETUP_LOVABLE.md); the managed AI key never leaves Lovable. Files stay in the browser; extracted text is sent to the configured cloud LLM service only after **Fill from documents**. Local tests use synthetic data and a stubbed gateway; they do not prove a live deployment works.

## Current review and scope

See [the final acceptance report](docs/FINAL_REVIEW.md) for the reviewed revision, validation, and remaining deployment checks. No new production deployment is implied by local tests. The current expanded reader must be deployed before live extraction can be accepted.

The agreed implementation keeps fixed 2026 tax parameters and full-year annualized comparisons. Exact start-date proration and automatic tax-year selection were deliberately deferred. Local tax remains manual. Medical comparisons show every entered plan, illustrative $500/$2,000/$20,000 spending scenarios, and cheapest/tied ranges rather than assuming a plan dominates. Retirement includes all confirmed fixed and earned-match funding in the 15% baseline target, keeps discretionary ranges separate, and projects accumulated employer money at risk after 1/2/3 years.

Browser scripts (`shots`, `a11y`, `responsive`) explicitly build in demo mode, even with a configured public `.env`, so UI checks are reproducible and consume no AI credits. `--no-build` reuses the last browser-check build. Use `npm run dev` for the actual configured-reader preview and `evaluate:reader` for live evaluation.

### Reader timeout diagnostics

The [reader reliability batch](docs/READER_RELIABILITY.md) adds explicit stage budgets, safe manual review when only plan-name reconciliation fails, and request references without logging source text. `npm run check:reader-review` tests the actual browser flow with intercepted fictional responses, including the manual inventory gate and responsive/accessibility checks. After deployment, `npm run evaluate:reader -- --probe` confirms the deployed revision without a model call. `--long --dry-run` validates the long fictional benchmark; `--long` runs it live and consumes AI credits.
