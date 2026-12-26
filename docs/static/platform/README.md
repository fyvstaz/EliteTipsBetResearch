# EliteTips platform architecture (phase 2)

## Runtime boundaries
- `platform/core`: UI state store, event bus and synchronous route error boundary. No domain data ownership.
- `platform/domains/reference-feed`: read-only adapter over the existing Reference Feed DOM counters and category label. It does not fetch, mutate or settle feed records.
- `platform/domains/our-engine`: candidate/production routing metadata only. Prediction execution remains in existing Engine services.
- `platform-shell.js`: navigation, route composition and read-only analytics presentation.

## Analytics contract
The Analytics route reports only the counters already rendered by the existing Reference Feed UI for the currently selected category. The settled sample is the displayed wins plus displayed losses. It does not infer all-time performance, reprocess history, query or update storage, recalculate model probabilities, or change settlement rules. Pending, void and unresolved picks are not counted as settled.

## Failure containment
Workspace rendering runs through a synchronous route boundary. A rendering exception is reported in an accessible alert panel; the boundary does not retry data operations or modify domain state. Failure reporting itself is guarded so a broken reporter cannot crash route handling.

## Data ownership and compatibility
Reference Feed and Our Engine remain separate domains. The shell reads existing Reference Feed summary counters only. Our Engine candidate routing remains presentation metadata and does not imply V2 production deployment. Existing prediction and archive runtimes are unchanged.

## Next migration seams
1. Move Our Engine fixture/history API clients behind dedicated read/write repositories with explicit contracts.
2. Move prediction archive and validation reads behind Engine-owned services.
3. Convert the legacy prediction renderer into reusable presentation components after DOM-contract tests cover every card/list/detail state.
4. Add browser-level route and responsive interaction tests.
5. Deploy the candidate shadow endpoint only after DB migrations, auth, rate limits and cache are verified.
