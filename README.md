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


## Independent prediction engine (experimental baseline)

`prediction_engine.py` is a standalone model that does **not** consume Elite Tips prediction selections. It estimates expected goals from historical finished fixtures using venue-split weighted team scoring/conceding rates, shrinks small samples toward league scoring averages, and converts expected goals to a Poisson score grid. It exposes probability estimates for 1X2, double chance, Over/Under 2.5, BTTS, and the most likely correct score, plus fair odds (the inverse probability, without bookmaker margin).

This is the first transparent independent baseline—not a verified reconstruction of Elite Tips' proprietary algorithm and not yet connected to the dashboard or a fixture-data provider. Before it is presented as usable tips, it needs a reliable historical fixture/results dataset, time-ordered backtesting, calibration and market-level evaluation. Thin data is marked `insufficient`; all output carries a validation warning. It is an experimental research engine, not a guarantee or betting advice.
