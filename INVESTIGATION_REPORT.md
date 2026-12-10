# Elite Tips Bet Technical Investigation Report

## Verified outcome

- APK SHA-256 matched
  `75468AED4504C13B833EAEC993D85A99F355D2C10115023A183F415BBC3946A1`,
  the value supplied in the investigation brief.
- The host `https://bettingtips-api.azurewebsites.net` was verified. Its public
  `/Mobile/WithPage` endpoint returned HTTP 200 for the `Football` test.
- The working endpoint is `/Mobile/WithPage?id=<app-id>&cat=<category>&day=<true|false>&page=<index>`.
- Live JSON structure is `CategoryList -> CouponList -> MatchList`.

## Extraction summary

| Category | Current records | Historical records | Effective pages |
|---|---:|---:|---:|
| Low Risk Tips | 3 | 148 | 2 per mode |
| Football | 4 | 196 | 2 per mode |
| Football VIP | 3 | 150 | 2 per mode |
| Daily 10+ Odds | 5 | 229 | 2 per mode |
| Correct Score VIP | 6 | 340 | 2 per mode |
| Big Risk Big Money | 1 | 50 | 2 per mode |
| Basketball Tips | 2 | 133 | 2 per mode |
| Tennis Tips | 2 | 87 | 2 per mode |

All eight categories were retrieved in both `day=true` and `day=false` mode.
The extractor stopped each category after detecting repeated/empty data pages;
it reached a pagination end condition on every run. The database contains 1,359
prediction rows and 1,359 distinct `PublicRow` match IDs in the observed data.

## Decryption

AES-128/CBC/PKCS7 decryption was validated against live API data. Decrypted
team names, coupon names, leagues, dates, times, odds and scores are coherent,
for example `Bayer Leverkusen`, `Leipzig`, `Germany Cup`, `20:00`, `1.35`,
and scores `4-4`.

The application status field decrypts to a MatchStatus image URL rather than a
text status. The URL value is not decoded into a win/loss label. A result was
therefore counted as settled only when a status was textually unambiguous or
the market and scores supported a simple, reliable comparison.

## Performance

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
- Automated tests: 27 passing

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
