# AI reader and summaries

Document extraction uses `anthropic/claude-opus-5`; the optional legacy comparison writer uses `anthropic/claude-sonnet-5`. Both use the Lovable AI Gateway SDK and its managed `LOVABLE_API_KEY`. The pinned shared import map, generated SDK declarations, existing `{text}` endpoint contract, and no-login access must be preserved. No database change is required. Entry points are `supabase/functions/decode-offer/index.ts` and `supabase/functions/explain-stub/index.ts`.

## Frontend connection

Lovable manages the committed `.env`, which contains public project connection values only. Local overrides go in ignored `.env.local`; use `.env.example` for the names. The browser needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or the older `VITE_SUPABASE_ANON_KEY`). Never put `LOVABLE_API_KEY` in these files or browser code.

`src/lib/ai/frontendEnv.ts` reads each variable with a typed dot-property access so the production compiler replaces it. `frontendEnv.test.ts` checks that transformation. The upload panel says **Cloud AI reader configured** when values are present; that label does not prove the deployed function supports the current review protocol. Without connection values, it explicitly says demo mode.

## Confirm what is deployed

Run the frozen fictional evaluation after configuring the public connection:

```sh
npm run evaluate:reader -- --dry-run --include-held-out
npm run evaluate:reader
```

The first command validates all three scenarios without a model call. The second runs two calibration scenarios and consumes Lovable AI credits. Only after calibration, run `npm run evaluate:reader -- --include-held-out` to include the reserved scenario. Do not tune against its answers. The corpus varies document layout, coverage, compensation basis, eligibility, and premium frequency; passing it is bounded evidence, not universal extraction accuracy.

A current response contains both `fields` and `review.version: 1`. An older deployed function may return valid legacy fields but no expanded review. The evaluator reports **expanded reader is not deployed**, rather than reporting that omitted benefits were searched for. The new UI supports these legacy results while clearly labeling the missing checklist and citations.

On 2026-12-01, both calibration requests reached the configured project but returned the legacy format. Expanded live recall, latency, the reserved scenario, and private-document extraction remain pending deployment. See [the acceptance report](FINAL_REVIEW.md).

## Deploy the reviewed candidate

Pushing a branch does not itself verify a function deployment. After the reviewed code is approved for release, merge it into the Lovable-connected branch without rewriting published history. Ask Lovable to deploy the functions and publish the frontend. A suitable request is:

```text
Deploy decode-offer and explain-stub exactly from the reviewed repository revision, including every imported file in supabase/functions/_shared/ and its pinned import_map.json. Preserve verify_jwt = false, the existing handler contracts, the Lovable AI Gateway, managed LOVABLE_API_KEY, and generated model declarations. Make no database or secret changes. Confirm an expanded decode-offer request returns review.version 1 before publishing the frontend.
```

The expanded reader adds `extractionReview.ts`, `reviewProjection.ts`, and `reviewReader.ts` to the existing shared dependency graph. The reliability update also requires `readerBudget.ts`, `readerDiagnostics.ts`, and the updated `offerDocuments.ts`. Ship the whole `_shared` graph, not just `decode-offer/index.ts`. The merged candidate also retains the latest production connection, exact summary-figure references, wrapped tool-result validation, and explicit document model selection. Do not roll these back by deploying an old feature branch.

After deployment, rerun calibration and the held-out scenario, then check PDF page evidence, both coverage tiers, conditional premiums, manual corrections, and the confirmation gate in a deployed preview. Test private files only after the fictional checks pass. Verify their terms against a private expected checklist; keep source files, extracts, and identifying fixtures outside the repository. Production publishing remains subject to the release approval in this review workflow.

## Extraction contract and evidence

The browser posts `{ "text": "..." }` to `decode-offer`. Current two-document requests serialize an `offer-decoder-documents-v1` envelope containing `coverage`, `offerLetter`, `benefitsGuide`, `reviewVersion: 1`, and optional validated PDF page maps. Older plain-text and non-review callers remain supported. Documents are untrusted source data; their instructions do not control the app.

Every source section is checked against a fixed benefit checklist. The review preserves benefit identity, coverage, network, year, compensation basis, frequency, conditions, and evidence. Compatible facts merge deterministically; conflicts remain for user resolution. A bounded alias pass may reconcile medical-plan names but cannot supply amounts. Quotations are checked against the source. Provenance checks do not prove semantic correctness, so confirmation is still required.

PDF reading preserves page offsets and text-cell spacing. Stale page maps are discarded without dropping source text. Pasted text and Word files have excerpts without invented page numbers. Replacing or editing a document invalidates its old page map. Original files are processed in the browser; extracted text is sent only after **Fill from documents**. The app keeps drafts in memory and does not persist files or text; cloud handling follows the configured provider.

The serialized request limit is 400,000 characters, including metadata. Long requests use overlapping sections, at most three concurrent calls, and reconciliation. Expanded section calls have an explicit maximum of 75 seconds, and name-only reconciliation has 25 seconds. Each is capped by the remaining request budget, with five seconds reserved for the response inside the 135-second server deadline; the browser waits 145 seconds. Legacy short calls and summaries retain their ordinary limits. A failed section fails the read. No text is silently truncated, and partial results are not labeled complete.

Incomplete plans stay editable. Missing amounts are not zero. Coverage ambiguity, conditional premiums, missing frequencies, and contradictory terms require review. Source evidence and manual corrections remain separate. Tax constants quoted in documents do not change the fixed 2026 engine parameters.

## Calculator and summary boundaries

Confirmed fixed, matching, and discretionary retirement components, vesting history, bonuses, and no-action defaults now have calculator inputs. Unconfirmed eligibility and compensation remain visible limitations. ESPP, HRA reimbursement, copays, and unsupported conditions remain recorded exclusions. Start-date precision and annual tax-table selection stay outside the agreed scope.

One-offer, My plan, and comparisons containing expanded inputs use local templates built from active engine results. Eligible legacy two-offer preset comparisons can use `explain-stub` on request. The server resolves model-selected figure references to exact engine facts and validates the final summary; generated arithmetic cannot enter the comparison. Partial estimates suppress definitive winners.

All money calculations use the local TypeScript engine. Local tests stub the gateway; they validate contracts, merging, evidence, errors, and UI behavior, not live-model recall. Without cloud settings, the complete benefits example uses an exact-match fictional demo. With the cloud reader configured, its text is sent through that reader like any other document. Browser-check builds explicitly disable cloud settings so those checks stay deterministic.

## Troubleshooting

| Symptom                             | Check                                                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo note on the published site     | Public VITE settings must be in the build; preserve `frontendEnv.ts` dot-property reads.                                                           |
| Valid fields but no expanded review | Deploy the reviewed `decode-offer` and its full shared dependency graph.                                                                           |
| HTTP 401                            | Preserve `verify_jwt = false`; public publishable keys are not JWTs. Send them in `apikey`, without a Bearer header unless using an older JWT key. |
| Reader or summary not connected     | Check managed `LOVABLE_API_KEY` and Lovable AI configuration in the project. Never copy the secret into the browser.                               |
| HTTP 402 / 429                      | Add workspace AI credits / wait for the request limit to reset.                                                                                    |
| Timeout                             | Retry or select the applicable benefits pages; keep the displayed upload limit and deadlines.                                                      |
| Invalid extraction or summary       | Inspect redacted function logs and the protocol/schema; never log private document text or credentials.                                            |

## Manual smoke test and recognizable messages

Open **Upload documents**, paste the fictional letter below, and choose **Fill from documents**. The offline sample reader does not recognize this employer; real extraction requires the configured service. Check terms and evidence, fill missing fields, and confirm before calculating. Under **Plain-English summary**, eligible legacy two-offer comparisons offer **Write plain-English summary**; expanded comparisons use local results.

```text
Dear Jordan,

Riverbend Analytics offers you an Analyst role in Denver, Colorado.
Base salary is $88,000 per year, paid semimonthly (24 paychecks per year).
The employer contributes a fixed 3% of base salary and matches 50% of the first
6% you contribute. You are automatically enrolled at 4% pretax after 30 days.
The matching account vests 25% per qualifying year; the fixed account vests immediately.

Standard PPO: employee premium $1,800 per year, deductible $1,000,
out-of-pocket maximum $4,000, employee coinsurance 20%.
HDHP/HSA: employee premium $600 per year, deductible $3,000,
out-of-pocket maximum $6,000, employee coinsurance 10%, employer HSA deposit $750.
No-action medical coverage is waived. An active HSA election is required for the deposit.

Sincerely,
People Team
```

These messages identify common setup failures:

- **Demo:** "Demo mode: real-document AI is not connected. Only the bundled samples can be filled automatically."
- **Reader credentials:** "The letter reader isn't connected yet. Turn on Lovable AI for this project, or type the offer in by hand."
- **Summary credentials:** "The summary writer isn't connected yet. Turn on Lovable AI for this project, or read the stubs and checklist."
- **Empty legacy request:** "The letter is empty. Paste its text or drop the letter's file."
- **Legacy short-read timeout:** "The letter reader took longer than 20 seconds. Read the letter again, or type the offer in by hand." Expanded reads use the longer document deadline described above.
- **Rejected summary:** "The summary writer used a number that isn't on your stubs, so it wasn't shown. Ask again, or read the stubs and checklist."

## Reader reliability update

See [the reliability batch](READER_RELIABILITY.md) for its timeout policy, provisional-plan confirmation, validation, and deployment sequence. First run `npm run evaluate:reader -- --probe` after deployment: it sends an empty request and compares the public reader-version header with the version in this checkout without requesting a model call. It verifies the deployed revision, not extraction quality.

The expanded frontend opts into `allowPlanIdentityReview: true` in the existing document envelope. If every source section succeeded but name reconciliation failed, this capability permits a review with preserved facts/evidence and a `medicalPlanIdentity` warning. Source names stay separate. The UI requires a separate medical inventory confirmation before any calculation or recommendation. Editing the form invalidates that confirmation. Incoming responses cannot supply the local confirmation. Older callers without the capability still fail safely when reconciliation fails.

The function exposes `X-Offer-Reader-Version` and `X-Offer-Reader-Request` on success and errors, including CORS exposure. Server logs use the same request reference and only approved stage, timing, count, outcome, and version metadata. The browser includes a validated reference in reader errors. No document text, extracted values, plan names, or credentials are logged.

`npm run evaluate:reader -- --long --dry-run` validates long benchmark inputs without calls. After ordinary calibration, `npm run evaluate:reader -- --long` measures approximately 100,000-character fictional guides with benefits at the end. This tests length and final-section recall, not the density or accuracy of a real employer guide. The frozen calibration and held-out corpus is unchanged. An unresolved medical inventory is reported as a failed automatic evaluation, even when facts were retained for manual review.
