# EliteTips platform architecture (phase 1)

## Runtime boundaries
- `platform/core`: small UI state store and event bus; no domain data ownership.
- `platform/domains/reference-feed`: read-only UI adapter that delegates to the pre-existing Reference Feed runtime. It does not own or mutate feed records.
- `platform/domains/our-engine`: Our Engine workspace metadata and model-routing presentation. Prediction execution remains in the existing Engine services.
- `platform-shell.js`: application navigation and workspace composition only.

## Data ownership
Reference Feed and Our Engine remain distinct domains. The shell may read Reference Feed summary counters for the overview, but does not write or transform Reference Feed records. Our Engine candidate routing is displayed as candidate metadata; the UI does not imply that V2 has been deployed.

## Next migration seams
1. Move Our Engine fixture/history API clients behind dedicated repositories.
2. Move prediction archive and validation reads behind Engine-owned services.
3. Convert the legacy prediction renderer into reusable presentation components.
4. Add route-level loading/error boundaries and component tests.
5. Deploy the candidate shadow endpoint only after DB migrations, auth, rate limits and cache are verified.

## Compatibility
The existing Reference Feed and Our Engine runtime is retained for this phase. This is an incremental architecture migration, not a claim that the legacy prediction runtime has already been rewritten.
