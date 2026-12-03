# Elite Tips Bet Research

This repository contains a public, read-only Python research tool for retrieving,
normalizing and analyzing data from the Elite Tips Bet Android application's
public API.

## Setup

```powershell
python -m pip install -r requirements.txt
Copy-Item config.example.json config.json
python main.py --category Football --day true --max-pages 3
python main.py
python -m pytest -q
```

## Extractor behavior

- Uses public HTTP GET requests with a configurable base URL and app ID.
- Preserves original responses under `data/raw/` as JSON text.
- Stops pagination on an empty page or a repeated page signature.
- Stores raw and normalized snapshots in `data/database/research.sqlite`.
- Decrypts fields using AES-128/CBC/PKCS7 with the first 16 UTF-8 bytes of the
  documented APK UUID as both key and IV.
- Produces CSV/JSON exports and JSON reports under `reports/`.

`config.json`, `data/`, `reports/`, `logs/`, and `*.sqlite*` are intentionally
gitignored. Do not commit generated datasets or private information.

## Win-rate rules

The reported win rate is `wins / (wins + losses) * 100`. Void, pending and
unresolved records are excluded from the denominator. Status strings and market
settlement rules are only labels, not independently verified predictions; small
or ambiguous samples must not be treated as evidence of long-term performance.

