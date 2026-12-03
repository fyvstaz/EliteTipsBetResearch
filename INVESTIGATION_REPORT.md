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
- Automated tests: 8 passing

Raw and generated data are intentionally excluded by `.gitignore`.
