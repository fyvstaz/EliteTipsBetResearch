# Our Engine V1 vs V2 — Paired ESPN Walk-Forward Backtest
**Run date:** 21 December 2026  
**Run:** [GitHub Actions #1](https://github.com/fyvstaz/EliteTipsBetResearch/actions/runs/50768521533)  
**Branch:** `engine/architecture-upgrade-audit`  
**Models:** frozen production V1 baseline vs `opp-adjusted-poisson-v2.0.0-candidate`  
**Reference Feed:** untouched.

## 1. Dataset and replay integrity

| Coverage item | Result |
|---|---:|
| Competitions | 10 |
| Teams in ESPN directories | 186 |
| Team-season schedule requests | 372 |
| Successful schedule requests | 372 |
| Failed requests | 0 |
| Unique completed historical matches | 4,915 |
| Target-window fixtures | 906 |
| Common fixtures evaluated | 849 |
| Fixtures skipped for insufficient V2 history | 57 |
| Invalid history rows / target rows | 0 / 0 |

Target window: **11 September 2026 through 4 December 2026**, using Africa/Lagos calendar dates. Historical match data was gathered from ESPN team schedules for seasons 2025 and 2026. Each target fixture was evaluated only with same-competition results whose Lagos-local date was strictly earlier than the fixture date.

Both models were scored on the exact same 849 fixtures. V1 is a frozen backtest-only copy of the venue-aware, recency-weighted Poisson model in `docs/static/app.js`; it is not imported by the production app. V2 uses its default parameters: 180-day half-life, ridge 1.5, 32 iterations, step 0.55, no intercept ridge, and no Dixon–Coles correction.

## 2. Overall market results

The evaluator selects the highest-probability outcome within each market and scores that binary event. Hit rate is therefore the accuracy of the model's top selection, not the accuracy of every possible outcome.

| Market | V1 hit | V2 hit | Δ hit | V1 Brier | V2 Brier | Δ Brier | V1 log loss | V2 log loss | V1 ECE | V2 ECE |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Double Chance | 75.15% | **77.15%** | **+2.00 pp** | 0.18679 | **0.17331** | **-0.01348** | 0.56052 | **0.52774** | 4.24% | **2.14%** |
| 1X2 | 49.00% | **52.53%** | **+3.53 pp** | 0.23741 | **0.23616** | -0.00125 | 0.66708 | **0.66505** | 3.17% | **2.80%** |
| Goals O/U 2.5 | **56.42%** | 55.12% | -1.30 pp | 0.25045 | **0.24894** | -0.00151 | 0.69719 | **0.69275** | **5.81%** | 6.16% |
| BTTS | **56.77%** | 56.42% | -0.35 pp | **0.24402** | 0.24533 | +0.00131 | **0.68144** | 0.68415 | 3.30% | **2.34%** |
| Correct Score | 10.72% | **11.43%** | +0.71 pp | **0.09617** | 0.10147 | +0.00530 | **0.34241** | 0.35636 | 1.37% | **1.27%** |

Lower Brier, log loss and ECE are better. Correct Score is a very low-probability modal-score event, so its probability metrics should be read in that context.

### Interpretation

- **Double Chance:** V2 is the strongest candidate. All three proper scoring/calibration measures improved, alongside hit rate.
- **1X2:** V2 improved hit rate by 3.53 percentage points with small improvements in Brier, log loss and ECE.
- **Goals:** mixed. Brier and log loss improve slightly, but hit rate and ECE regress.
- **BTTS:** mixed-to-negative. V2 has lower ECE but worse Brier and log loss, with a slightly lower hit rate.
- **Correct Score:** do not promote V2. Hit rate rises modestly but Brier and log loss deteriorate.

## 3. Double Chance by competition

| Competition | n | V1 hit | V2 hit | Δ hit | V1 Brier | V2 Brier |
|---|---:|---:|---:|---:|---:|---:|
| England Championship | 146 | 71.92% | 73.97% | +2.05 pp | 0.20239 | 0.19374 |
| England Premier League | 91 | 80.22% | 76.92% | -3.30 pp | 0.16324 | 0.17077 |
| France League | 76 | 78.95% | 77.63% | -1.32 pp | 0.17297 | 0.17055 |
| Germany 2 League | 75 | 69.33% | 72.00% | +2.67 pp | 0.22106 | 0.20470 |
| Germany League | 71 | 78.87% | 87.32% | +8.45 pp | 0.15940 | 0.11301 |
| Italy League | 92 | 76.09% | 79.35% | +3.26 pp | 0.17868 | 0.15985 |
| Netherlands League | 79 | 69.62% | 77.22% | +7.59 pp | 0.22067 | 0.17865 |
| Portugal League | 62 | 82.26% | 77.42% | -4.84 pp | 0.14498 | 0.16643 |
| Scotland League | 62 | 70.97% | 77.42% | +6.45 pp | 0.21397 | 0.17837 |
| Spain League | 95 | 75.79% | 75.79% | 0.00 pp | 0.17906 | 0.17658 |

The league split prevents a blanket promotion. England Premier League and Portugal regress on both hit rate and Brier score. France has a lower hit rate but a slightly better Brier score. Germany, Netherlands, Scotland, Italy and both second-tier leagues are promising, but per-league sample sizes remain modest.

## 4. Statistical caveats

- Hit-rate confidence intervals overlap for the overall V1/V2 comparisons. The replay is evidence of a candidate improvement, not proof of a durable edge.
- The 849-fixture period has now been inspected and is **not a blind holdout** for future tuning decisions.
- The replay compares top-probability market selections, not a pre-registered staking strategy.
- No historical entry/closing bookmaker prices were captured: current `engine_odds_snapshots` count is zero. No ROI or CLV claim can be made.
- The optional Dixon–Coles correction was disabled; this replay does not test its effect.
- ESPN coverage was complete for the selected schedule requests, but ESPN is still one data source. Team naming, postponements, neutral venues and competition-specific schedule quirks require ongoing QA.

## 5. Promotion decision

**Decision: no full production promotion.**

1. Keep V2 as an isolated candidate.
2. Prioritise Double Chance and 1X2 for further forward shadow validation.
3. Keep V1 as the fallback for Goals, BTTS and Correct Score until those markets pass their own gates.
4. Treat England Premier League and Portugal Double Chance as explicit V2 regression cases.
5. Do not enable Dixon–Coles or retune on this already-inspected window.
6. Start a fresh, frozen 90-day forward shadow period after parameters and market rules are locked.
7. Promote market-by-market and competition-by-competition only after the fresh window confirms improvement with adequate sample size and proper scoring.

## 6. Reproducibility

- Dataset collector: `scripts/fetch-espn-replay-data.mjs`
- Paired evaluator: `scripts/evaluate-engine-v2.mjs`
- Frozen V1 comparator: `supabase/functions/_shared/football-model-v1-baseline.mjs`
- V2 candidate: `supabase/functions/_shared/football-model-v2.mjs`
- Artifact: [raw ESPN dataset and paired JSON report](https://github.com/fyvstaz/EliteTipsBetResearch/actions/runs/50768521533/artifacts/17424200908)
- Automated tests: [14 passing Node tests and Deno endpoint type-check](https://github.com/fyvstaz/EliteTipsBetResearch/actions/runs/50768332685)

No production database, Reference Feed, or live endpoint was modified during this replay.
