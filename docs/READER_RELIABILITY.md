# Reader timeout reliability

Branch: `codex/reader-timeout-reliability`, based on merged main `3704264`. Reader revision: `2026-12-02-reliability-v1`. This batch is local until reviewed and deployed.

## Behavior

The previous reader capped expanded section calls at 45 seconds and accidentally left name-only reconciliation on an 18-second default. Several waves shared a 135-second deadline, but every failure used the same timeout message. This update gives each stage an explicit budget and diagnostic reference. The observed production timeout has not been assigned to a specific stage from logs; these are verified code weaknesses, not a claim of a confirmed production root cause.

Expanded source calls may use up to 75 seconds and name-only reconciliation up to 25 seconds, capped by the time remaining before a five-second response reserve. The overall server deadline stays 135 seconds and the browser limit stays 145 seconds. At most three section calls run concurrently. Queued work, initialization, and running calls share the deadline. Deadline races stop waiting even when a dependency does not settle on abort, and abort signals propagate to the gateway and sibling workers. No automatic model retries are added.

All source sections must succeed before a review is returned. No failed or unread section is labeled checked. Every character remains covered by overlapping sections, including the final benefits page; the 400,000-character request limit is unchanged. These size limits do not guarantee that every document completes under every live latency condition.

If only medical plan-name reconciliation fails after source extraction is complete, supported clients receive the unmerged facts, conditions, and evidence with a medical inventory warning. Exact duplicate terms still merge deterministically. Uncertain names are not guessed or merged by matching dollar values. Medical projections, all calculations, recommendations, and comparisons remain blocked until the user explicitly checks the plan inventory, removes duplicate form entries, verifies costs, and makes the separate inventory confirmation. The normal overall confirmation is still required. Form/review edits reset the inventory confirmation; source evidence is preserved. Server-supplied confirmation is never trusted.

The existing `{text}` contract and `review.version: 1` remain. New frontends explicitly opt into provisional identities with `allowPlanIdentityReview: true`. An older page without that capability receives a clear failure if reconciliation cannot finish, rather than interpreting a new warning it cannot enforce. Successful ordinary and legacy responses remain compatible. Opus extraction, Sonnet summaries, the pinned gateway import map, managed secret, no-login access, and generated contracts are preserved. Finance calculations are unchanged.

## Diagnosis

Public response headers identify the deployed reader revision and request reference. Both are CORS-exposed. The browser appends a validated request reference to reader errors. Logs contain fixed stage/outcome/reason codes, counts, elapsed and stage-duration milliseconds, model ID, revision, and reference only. They exclude source text, evidence, plan names, extracted amounts, keys, and raw provider error messages.

The reference lets the Lovable project owner find whether the failure was a source-call limit, request deadline, cancelled worker, client cancellation, or invalid/upstream result. Stages distinguish offer sections, benefits sections, name reconciliation, and assembly. Successful provisional fallback is logged separately from a complete name pass.

## Validation

Automated tests cover slow section/name calls beyond the old cutoffs, a stalled SDK that ignores abort, later-wave deadline exhaustion, sibling cancellation, cancellation during reconciliation, preserved facts/evidence on timeout or invalid name mappings, strict warning validation, separate inventory confirmation, invalidation after edits, and suppression of calculations and comparisons while identities are unresolved. Older clients, existing extraction/summary contracts, and source-section completeness remain regression checks. Test fixtures are fictional; private PDFs and their extracts are not committed.

Validation completed on 2026-12-02:

- `npm run verify`: passed typecheck, lint, 814 tests across 66 files, and the production build. Six existing Fast Refresh lint warnings remain.
- `npm run check:reader-review`: actual browser/HTTP-client flow passed at 375, 768, and 1280 px. It checks error references, document retention, retry, capability negotiation, the inventory gate, saving, reopening, and invalidation after edits. No serious/critical axe findings or horizontal overflow. All cloud responses were intercepted fictional fixtures; no live AI calls.
- Both ordinary and long corpus dry runs passed; the frozen corpus is unchanged. Script syntax and patch whitespace checks passed.
- Review screenshots and the browser report are local under `harness/shots/reader-reliability/` and are not committed.

Stubbed model tests validate behavior under controlled timings; live performance and recall require the deployed function. No claim is made that the private guide now completes against production. After deployment, start with the zero-credit revision probe, then live calibration and the long benchmark before private documents.

## Review and deployment

1. Review this branch and its validation; merge through the normal PR workflow without rewriting published history.
2. Deploy `decode-offer` with its entire imported `_shared` graph, including `readerBudget.ts`, `readerDiagnostics.ts`, `offerDocuments.ts`, `reviewReader.ts`, `extractionReview.ts`, and `reviewProjection.ts`. Preserve `import_map.json`, the managed gateway secret, generated declarations, and `verify_jwt = false`. Publish the matching frontend so its confirmation capability is present. No database or secret changes are needed.
3. Run `npm run evaluate:reader -- --probe`. An HTTP 400 for an empty request with the matching revision confirms deployment without asking the model to read anything.
4. Run calibration, then `npm run evaluate:reader -- --long`; inspect elapsed times and references for failures. Run the reserved scenario only after calibration. A provisional inventory is not scored as successful automatic extraction.
5. Test the private offer/guide against the private expected-terms checklist after fictional checks pass. Check both coverage tiers, all plan/contribution identities, conditions, evidence, and manual overrides. Keep private text and results outside Git.

No deployment or production success is implied by local checks. If the synchronous deadline still cannot accommodate realistic dense guides, use the timing evidence to plan a separate architecture change rather than increasing deadlines beyond verified hosting limits.
