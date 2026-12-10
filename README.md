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

The navigation includes all 18 reference categories. Their verified IDs and
decrypted response names are registered in `config.example.json`; an existing
`config.json` is merged with those defaults so custom settings remain while new
verified categories are available. The request uses each registered category
key as `cat`, then checks the decrypted response ID and name before storing
records. The `Football` request resolves to source name `Just Football` and ID
658. No category is populated from another feed.

To populate all categories and both periods before opening the dashboard, run:

```powershell
python main.py --max-pages 3
```

The dashboard refreshes the selected category and period only, with a maximum
of five pages per click. Historical and current data are kept distinct in the
interface. The extractor respects the API's `HasNextPage` flag even when an
intermediate page is empty, detects repeated pages, and reports a reached page
limit as an incomplete refresh. A successful retrieval time means when this
server last fetched upstream data; the API does not provide a separate
publication timestamp. The source may return the same fixtures after a refresh.

## Existing extractor / tests

```powershell
python main.py --category Football --day true --max-pages 3
.\.venv\Scripts\python.exe -m pytest -q
```

## Configuration

The app reads `config.json` when present. Otherwise, `ELITE_API_BASE_URL` and
`ELITE_APP_ID` override the public defaults in `config.example.json`.
`ELITE_CONFIG` selects a different JSON config file, and `ELITE_DATA_DIR`
selects the directory for the SQLite database, raw responses and logs. Use an
absolute persistent path for hosted deployment. `HOST` and `PORT` are used by
the local development server.

## Deployment

The production WSGI command is in `Procfile`. It binds to the provider's
`PORT`, runs a single Gunicorn process with request threads, and allows time for
the bounded upstream refresh. The single process is intentional: it makes the
in-process refresh lock effective across all web requests.

The database and raw files must live on persistent storage. Render's free
services use ephemeral local storage and do not support persistent disks; its
free Postgres also expires after 30 days, so neither is a durable drop-in for
the existing SQLite database. PythonAnywhere's free account has restricted
outbound internet access; the public allowlist currently includes only selected
Azure Websites hosts, not `bettingtips-api.azurewebsites.net`. It would require
PythonAnywhere to approve that host before automatic feed refresh can work.

Oracle documents Always Free compute and storage resources, but its account
signup includes a 30-day promotional credit, requires payment-card verification,
and Always Free capacity depends on region. That is a possible VM host only if
you explicitly accept those account terms and provision Always Free resources
only. This Flask branch has not been deployed. The public GitHub Pages site is a
separate Supabase-backed application; Pages cannot host the Flask refresh API.
A live `Combo Tips` request to its deployed `elite-tips-feed-refresh` function
returned HTTP 400 (`Valid category and boolean day required`). That function's
source is not tracked here, and other new categories have not been tested
through it. A production Pages integration therefore requires the authorized
Supabase function source and deployment access; do not treat a Pages workflow
run as a Flask deployment.
Do not upgrade the account or select paid resources.

Provider references checked:

- [PythonAnywhere pricing and free-account limits](https://www.pythonanywhere.com/pricing/)
- [PythonAnywhere free-account outbound allowlist](https://www.pythonanywhere.com/whitelist/)
- [Render free-service limitations](https://render.com/docs/free)
- [Render persistent disks](https://render.com/docs/disks)
- [Oracle Always Free and Free Tier terms](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm)

Before any public release, confirm that you accept the provider's account
requirements, mount persistent storage and set `ELITE_DATA_DIR`, then upload or
restore the existing SQLite database and raw data yourself. Keep refresh
requests bounded; the server rejects concurrent refreshes but does not provide
authentication for public visitors.

## Data storage and privacy

`config.json`, `data/`, `reports/`, `logs/`, and SQLite files are gitignored. Raw API responses and local research data are not part of the repository. This interface displays upstream data and does not verify prediction accuracy or guarantee outcomes.
