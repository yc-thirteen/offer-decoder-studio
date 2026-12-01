# AI gateway update
- [x] Enable Cloud and confirm Lovable AI availability.
- [x] Update existing model calls, secrets, error handling, and function configuration.
- [x] Test both functions and the no-login frontend flow (104 regression tests; live reader and summary returned 200).
- [x] Deploy both functions and request publication.

# Final AI summary repair
- [x] Make generated summaries use validated engine figures without inventing numbers.
- [x] Run regression tests and verify visitor summaries on desktop and mobile.
- [x] Deploy the repaired function and complete basic security checks; request final publication.

# Published reader connection repair
- [x] Reproduce the live-only demo fallback and correct production settings replacement.
- [x] Run production transformation regression tests and verify real-document extraction (51 tests passed; real offer returned HTTP 200).
- [x] Request publication of the repair; verify both offer slots, two-document uploads, and summaries on desktop and mobile in preview (HTTP 200).
- [x] Verify the live reader after publication finishes — the Meridian PDF filled successfully on the live site.

# Smarter document reader
- [x] Select available Claude Opus for document extraction only and generate its SDK contract.
- [x] Test model selection (44 tests passed) and verify the Meridian PDF through the live visitor screen (HTTP 200; Claude Opus 5 confirmed).
- [x] Deploy the upgraded reader and save the changes.

# Combined-document reader repair
- [x] Handle the observed extra tool-input envelope without weakening field validation.
- [x] Run combined-document regressions (71 tests passed) and verify a live visitor read with the uploaded Meridian PDF and a long benefits section from the failed request (HTTP 200; review visible; no runtime errors).
- [x] Deploy the shared repair to both functions and save the changes.