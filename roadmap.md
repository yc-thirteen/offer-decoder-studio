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
- [ ] Verify the live reader after publication finishes — the single post-publication check still served the previous demo version.