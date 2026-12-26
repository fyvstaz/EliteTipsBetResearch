# Elite Tips Bet — extraction engine and web replica

A read-only research extractor and browser-based interface for viewing predictions returned by the Elite Tips public API. The web interface reuses the existing Python extractor and AES decryption code; API requests and decryption stay on the server.

## Run locally (Windows PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item config.example.json config.json
python webapp.py
```

Open **http://127.0.0.1:5000**. The dashboard loads saved records first and automatically requests the selected category/period if its local cache is empty. Use **Refresh feed** to retrieve it again. The first load may take a little time because it contacts the upstream API.

To populate all categories and both periods before opening the dashboard, run:

```powershell
python main.py --max-pages 3
```

The dashboard refreshes the selected category and period only, with a maximum of five pages per click. Historical and current data are kept distinct in the interface.

## Existing extractor / tests

```powershell
python main.py --category Football --day true --max-pages 3
python -m pytest -q
```

## Configuration

The local app reads `config.json` when present. For deployment, the app can read `ELITE_API_BASE_URL` and `ELITE_APP_ID` environment variables; otherwise it uses the public API values in `config.example.json`. Do not expose credentials or decryption material in frontend code.

## Deployment

The app is a standard Flask WSGI service (`gunicorn webapp:app`, see `Procfile`). It can be deployed to a Python host that supports persistent storage. **Important:** the SQLite database and raw-response directories must be on persistent storage, or cached predictions will disappear when an instance restarts/redeploys. Some free hosting tiers sleep or provide ephemeral disks; test those limitations before relying on them. Do not deploy a public refresh endpoint without adding rate limiting or access control if the upstream service's usage rules require it.

## Data storage and privacy

`config.json`, `data/`, `reports/`, `logs/`, and SQLite files are gitignored. Raw API responses and local research data are not part of the repository. This interface displays upstream data and does not verify prediction accuracy or guarantee outcomes.


## Two prediction sources in the dashboard

The prediction centre now has separate **Elite Tips** and **Our Engine** source tabs:

- **Elite Tips** displays selections fetched from the public feed and continues to use the existing feed refresh, saved-cache, stale-record reconciliation, and settlement display.
- **Our Engine** calls `/api/our-predictions` and computes a model market/probability/fair-odds estimate with the experimental baseline. The upstream feed is used only to discover current candidate fixtures; the Elite Tips' selection and odds are not inputs to the model calculation.
- The first model integration is football-only. Basketball and tennis categories return an explicit unsupported notice.
- Model candidates are built from non-stale current-feed rows without a score. Training history uses stored finished scores from the candidate’s league (when identified) and only records dated strictly before each candidate fixture date. Same-day, future, and cross-league scores are excluded.
- The “Previous tips” period does not show retroactively generated model predictions. A model archive must be captured at prediction time before it can be shown as history and evaluated without look-ahead bias.
- Both sources retain the existing Card, List, and Detail display modes. Source switching does not trigger an upstream refresh; use **Refresh feed** in the Elite Tips source to update current fixture candidates.

## Independent prediction engine (experimental baseline)

`prediction_engine.py` is a standalone model that does **not** consume Elite Tips prediction selections. It estimates expected goals from historical finished fixtures using venue-split weighted team scoring/conceding rates, shrinks small samples toward league scoring averages, and converts expected goals to a Poisson score grid. It exposes probability estimates for 1X2, double chance, Over/Under 2.5, BTTS, and the most likely correct score, plus fair odds (inverse probability, without bookmaker margin).

This is a transparent independent baseline—not a verified reconstruction of Elite Tips' proprietary algorithm and not yet backtested/calibrated. Thin data is marked `insufficient`; output is experimental estimates, not a guarantee or betting advice. A reliable results dataset, time-ordered backtesting, calibration, and market-level evaluation remain required before the engine can be judged as a useful predictor.
