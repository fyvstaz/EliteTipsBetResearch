# Elite Tips Bet Technical Investigation Report

## Live feed verification update - 2026-12-10

The 18 categories below were requested from the live
`Mobile/WithPage` endpoint in both `day=true` and `day=false` modes. The
response category ID and source name were decrypted and checked against the
registry; each request returned HTTP 200 and parsed independently. The 36
responses were staged in a disposable SQLite database for verification, then
that temporary database was removed. The existing ignored research database
was not changed because its directory ACL is read/execute-only for this
process.

| Category (decrypted source name) | Verified ID | HTTP (`true` / `false`) | Records (`true` / `false`) | Latest `day=true` fixture | Pagination (`true` / `false`) | Status |
|---|---:|---|---:|---|---|---|
| Low Risk Tips | 657 | 200 / 200 | 4 / 149 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Football / Just Football | 658 | 200 / 200 | 4 / 198 | 2026-12-07 | 1 page / 1 page; no next page | Verified; request alias `Football` returns `Just Football`; no future-dated daily fixtures |
| Football VIP | 875 | 200 / 200 | 3 / 151 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Daily 10+ Odds | 661 | 200 / 200 | 5 / 232 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Correct Score VIP | 652 | 200 / 200 | 9 / 335 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Big Risk Big Money | 656 | 200 / 200 | 1 / 49 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Basketball Tips | 655 | 200 / 200 | 3 / 133 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Tennis Tips | 662 | 200 / 200 | 3 / 86 | 2026-12-09 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Combo Tips | 872 | 200 / 200 | 2 / 94 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Over-Under | 660 | 200 / 200 | 1 / 147 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Popular Bets | 659 | 200 / 200 | 0 / 242 | No daily-mode records | 1 page / 1 page; no next page | Verified historical feed; current-mode response is genuinely empty |
| Single Game | 871 | 200 / 200 | 1 / 50 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Elite VIP | 647 | 200 / 200 | 2 / 123 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Special VIP | 648 | 200 / 200 | 2 / 102 | 2026-12-02 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Fixed VIP | 874 | 200 / 200 | 2 / 104 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| HT-FT VIP | 653 | 200 / 200 | 9 / 295 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| Daily 50+Odds VIP | 654 | 200 / 200 | 3 / 142 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |
| All Sports VIP | 649 | 200 / 200 | 2 / 102 | 2026-12-07 | 1 page / 1 page; no next page | Verified; no future-dated daily fixtures |

Totals: 56 `day=true` records, 2,734 `day=false` records, and 2,790 API
records parsed. All 2,790 returned match IDs were distinct in this response
set. `HasNextPage` was false for all 36 page-zero responses, so page one was
not requested. The extractor pagination tests separately cover continuing
after an empty page that explicitly reports a next page.

The last successful source retrieval was **2026-12-10 21:00:31 UTC**. The API
does not expose a source-publication timestamp; this is the retrieval time, not
the time the source published the predictions. Every non-empty `day=true`
fixture date was before the retrieval date (latest was 2026-12-09), so these
are not verified upcoming picks. The API returned no future-dated daily
fixtures. `Popular Bets` is a valid, decrypted category with 242 historical
records, but its `day=true` response contains zero records; no records were
fabricated or borrowed from another category.

The existing local SQLite database remains unchanged: 1,370 prediction rows,
1,367 distinct match IDs, only the original eight categories, and latest
retrieval `2026-12-03T17:43:30.728207+00:00`. It has no records from these new
live captures. The process could read the database but could not perform the
additive schema migration because the data directory ACL does not grant write
access. No permission changes were attempted.

## Production and deployment status

The public site is `https://fyvstaz.github.io/EliteTipsBetResearch/`, served
from the separate Supabase-backed `main` branch (commit
`9cb99053f475a0c524a986a139e6e3dc38ae51bd`). Its Pages workflow last succeeded
for that commit. This Flask branch is not deployed by GitHub Pages.

A live request to the deployed `elite-tips-feed-refresh` function for
`Combo Tips` returned HTTP 400 with `Valid category and boolean day required`.
Only this new category was probed through that function; its implementation is
not tracked in `supabase/functions` and the repository workflow deploys Pages,
not Supabase functions. Therefore direct API verification does not mean the
production site can refresh or display the new feeds. A browser inspection of
the deployed page showed only seven category buttons; Correct Score VIP and
the ten additions are absent. The cached Low Risk page showed one pending
fixture (23:00 local kickoff) with a last-sync time of 18:27 local, earlier
than the 22:00 local direct-source verification. It is cached production data,
not evidence that the later API response contains an upcoming fixture.

The current `main` frontend's static regression tests for
Card/List/Detailed rendering and the hidden List-view bookmaker-capture panel
pass (22/22). These test the shared renderers, not the absent categories. The
new categories are not deployed.

The requested Flask-branch test suite passes **37/37**. These tests cover the
18-entry registry, decrypted identity checks, independent date-mode retrieval,
pagination after an empty page, duplicate prevention across pages, empty
Popular Bets handling, additive schema migration, historical-value
preservation, and navigation rendering.

To complete a production Pages integration, the missing prerequisite is the
authorized source and deployment path for the deployed Supabase feed-refresh
function. The local database write was blocked because this execution context
has read/execute-only access; the file owner has full control, so persistence
may be rerun under the owner's normal local process. No ACL changes were
attempted. No Supabase credentials were requested, exposed, or changed.

The earlier extraction and performance sections below are historical report
material. Their archived capture counts are not the live counts in the table
above.

## Verified outcome

- APK SHA-256 matched
  `75468AED4504C13B833EAEC993D85A99F355D2C10115023A183F415BBC3946A1`,
  the value supplied in the investigation brief.
- The host `https://bettingtips-api.azurewebsites.net` was verified. Its public
  `/Mobile/WithPage` endpoint returned HTTP 200 for the `Football` test.
- The working endpoint is `/Mobile/WithPage?id=<app-id>&cat=<category>&day=<true|false>&page=<index>`.
- Live JSON structure is `CategoryList -> CouponList -> MatchList`.

## Historical API extraction snapshot (prior pass)

The counts below were recorded before the 2026-12-10 verification and are
retained only as earlier research context. Use the live table above for current
API counts; the old page counts do not describe the 2026-12-10 responses.

| Category | Prior `day=true` records | Prior `day=false` records | Prior effective pages |
|---|---:|---:|---:|
| Low Risk Tips | 3 | 148 | 2 per mode |
| Football | 4 | 196 | 2 per mode |
| Football VIP | 3 | 150 | 2 per mode |
| Daily 10+ Odds | 5 | 229 | 2 per mode |
| Correct Score VIP | 6 | 340 | 2 per mode |
| Big Risk Big Money | 1 | 50 | 2 per mode |
| Basketball Tips | 2 | 133 | 2 per mode |
| Tennis Tips | 2 | 87 | 2 per mode |

This earlier pass reported eight categories. The existing local database
observed during the 2026-12-10 follow-up contains 1,370 rows and 1,367 distinct
match IDs; it remains unmodified and contains only those original eight
categories.

## Decryption

AES-128/CBC/PKCS7 decryption was validated against live API data. Decrypted
team names, coupon names, leagues, dates, times, odds and scores are coherent,
for example `Bayer Leverkusen`, `Leipzig`, `Germany Cup`, `20:00`, `1.35`,
and scores `4-4`.

The application status field decrypts to a MatchStatus image URL rather than a
text status. The URL value is not decoded into a win/loss label. A result was
therefore counted as settled only when a status was textually unambiguous or
the market and scores supported a simple, reliable comparison.

## Historical performance snapshot (prior archived sample)

- Total records: 1,359
- Settled by verified simple-market rules: 317
- Wins: 172
- Losses: 145
- Voids: 0
- Pending: 0
- Unresolved: 1,042
- Win rate: 54.26% (`172 / (172 + 145)`)
- Loss rate: 45.74%

This win rate is based on 317 inferable records, not all 1,359 rows. It must not
be presented as evidence of long-term performance. Records with missing, image-
based, or ambiguous status values remain unresolved.

## Reports and data

- SQLite: `data/database/research.sqlite`
- Raw responses: `data/raw/`
- CSV/JSON: `reports/`
- Automated tests at the time of this earlier report: 27 passing

Raw and generated data are intentionally excluded by `.gitignore`.

## Static APK verification

- The APK identity is `com.elitetips.bet`, version `1.3.0`, and the SHA-256 digest
  is `75468AED4504C13B8339AEC993D85A99F355D2C10115023A183F415BBC3946A1`.
- The manifest launchable activity is `com.hiba.supertipsbet.SplashActivity`,
  confirming that `com.hiba.supertipsbet` is the app implementation package
  embedded in the `com.elitetips.bet` install identity.
- JADX decompilation completed with 2422 source units processed. Ten non-source
  decompiler diagnostics were reported, but the relevant app, entity, API and
  decryption classes were present.
- The app uses `https://bettingtips-api.azurewebsites.net/` and
  `/Mobile/WithPage?id=16A4C3A1-9EBC-4D31-8555-9B16C106CA27`
  with `cat`, `day`, and `page` parameters.
- The APK menu-name register in `entity/MenuItem.java` proves that category
  navigation sends exact display names to the API rather than menu indexes.
- AES verification uses AES-128/CBC/PKCS5Padding. The 16-byte key and IV are
  the first 16 UTF-8 bytes of
  `1BBE0E5E-4DAE-4B83-BF9A-C4029077B0BE`.

## Verified category register

| Category | Verified live API ID | Exact APK/API name | Live page 0 status |
|---|---:|---|---|
| Elite VIP | 647 | Elite VIP | VERIFIED |
| Special VIP | 648 | Special VIP | VERIFIED |
| Fixed VIP | 874 | Fixed VIP | VERIFIED |
| HT-FT VIP | 653 | HT-FT VIP | VERIFIED |
| Daily 50 Odds | 654 | Daily 50+Odds VIP | VERIFIED |
| All Sports VIP | 649 | All Sports VIP | VERIFIED |
| Combo Tips | 872 | Combo Tips | VERIFIED |
| Over-Under | 660 | Over-Under | VERIFIED |
| Popular Bets | 659 | Popular Bets | VERIFIED; no current picks on verification date |
| Single Game | 871 | Single Game | VERIFIED |
| Football VIP | 875 | Football VIP | VERIFIED |
| Daily 10+ Odds | 661 | Daily 10+ Odds | VERIFIED |
| Low Risk Tips | 657 | Low Risk Tips | VERIFIED |
| Basketball Tips | 655 | Basketball Tips | VERIFIED |
| Tennis Tips | 662 | Tennis Tips | VERIFIED |
| Big Risk Big Money | 656 | Big Risk Big Money | VERIFIED |
| Correct Score VIP | 652 | Correct Score VIP | VERIFIED |
| Football / Just Football | 658 | Just Football | VERIFIED |

The exact names `Daily 50 Odds` and `Over Under` returned `Undefined Category`
when tested. The exact APK/live names above are therefore used.
