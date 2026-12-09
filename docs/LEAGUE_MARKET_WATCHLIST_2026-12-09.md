# League × Market Validation Watchlist — 9 December 2026

## Purpose

This is a research-priority layer for the existing independent prediction engine. It does **not** change the weighted-Poisson model, probabilities, fair odds, market availability, category thresholds, or selection order. A watchlist label means “collect and validate more evidence here”, not “this is a proven profitable edge”.

## Reference-feed observations

The following league-market cells had the larger settled samples in the reference-feed extract. Wins/losses and hit rates are reproduced from that extract:

| Competition | Market group | Wins / losses | Hit rate |
|---|---|---:|---:|
| Turkey League | Match Winner / Handicap | 31 / 5 | 86.1% |
| Champions League | Match Winner / Handicap | 23 / 5 | 82.1% |
| Turkey League | Correct Score | 19 / 6 | 76.0% |
| UEFA Nations* | Match Winner / Handicap | 18 / 3 | 85.7% |
| Spain League | Match Winner / Handicap | 17 / 3 | 85.0% |
| Italy League | Match Winner / Handicap | 18 / 1 | 94.7% |
| Italy League | Correct Score | 14 / 1 | 93.3% |
| England Premier League | Match Winner / Handicap | 12 / 3 | 80.0% |
| UEFA League | Match Winner / Handicap | 11 / 2 | 84.6% |
| UEFA League | Correct Score | 9 / 4 | 69.2% |

*The source feed has spelling/name variants around UEFA Nations (including “NATIONEL”). The app maps those variants to a common watchlist label for monitoring; this is not a change to stored competition names.*

## How the app now uses this

The Our Engine views display a small **VALIDATION PRIORITY** label when a prediction belongs to one of these league-market cells. The mapping recognizes common aliases such as Premier League / England Premier League, Serie A / Italy League, La Liga / Spain League, UEFA Champions League / Champions League, and UEFA Nations / UEFA NATIONEL.

Market grouping is intentionally narrow:
- Correct Score is recognized explicitly.
- Match Winner / Handicap is recognized from 1X2, match-winner, full-time-result, moneyline, or handicap market labels.
- Double Chance, BTTS, and Goals markets are not silently folded into either group.

The labels appear in Card, List, and Detailed views. They are informational only and do not alter the model.

## Evidence limitations

- These are reference-feed settled records, not independently generated Our Engine predictions.
- The market grouping was text-based and may combine some straight winner and handicap selections; it is a monitoring taxonomy, not a clean bookmaker-market taxonomy.
- Hit rate alone does not measure return. Odds, bookmaker, entry timing, closing prices, void handling, and selection independence are required for ROI and closing-line-value analysis.
- Small cells such as Italy Correct Score (14 wins, 1 loss) are particularly vulnerable to sampling noise and selection bias.
- The reference feed has substantial pending/unsettled records in some categories. Do not treat pending tips as wins or losses.

## Adoption gates

1. Keep the watchlist visible for monitoring; do not boost probabilities or bypass existing category gates.
2. Compare each watchlist cell against the same market outside the watchlist and against the relevant league baseline.
3. Require chronological, out-of-sample Our Engine predictions with saved feature and forecast snapshots from the original decision time.
4. Track calibration (Brier score, log loss, reliability/ECE), settled hit rate, and verified entry/closing odds. Report ROI and CLV only where actual bookmaker prices are recorded.
5. Use at least 50 settled independent outcomes as an initial investigation floor and preferably 100+ before considering a league-market-specific production rule. The existing platform-wide quality gate remains stricter and takes precedence.
6. Do not promote any relationship unless it improves out-of-sample performance without worsening calibration or price-based metrics.

## Next coverage work

Competition aliases should be normalized for analysis without overwriting the original feed label. Missing competitions (including Turkey 2 League and the other reference-feed candidates) must be checked against live ESPN endpoints and historical coverage before adding IDs or broadening production fixture coverage. No unverified competition IDs are introduced by this change.

## Build

Frontend build: `20261209-73`.
