$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$python = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    Write-Host "Creating local Python environment..." -ForegroundColor Cyan
    python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw "Could not create virtual environment. Check that Python is installed." }
}

Write-Host "Installing application dependencies..." -ForegroundColor Cyan
& $python -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }

if (-not (Test-Path "config.json")) {
    Copy-Item "config.example.json" "config.json"
    Write-Host "Created config.json from the example configuration."
}

Write-Host "Running automated tests..." -ForegroundColor Cyan
& $python -m pytest -q
if ($LASTEXITCODE -ne 0) { throw "Tests failed. The web server was not started." }

Write-Host ""
Write-Host "Tests passed. Starting the web app..." -ForegroundColor Green
Write-Host "Open http://127.0.0.1:5000 in your browser."
Write-Host "Keep this PowerShell window open. Press Ctrl+C to stop the server."
& $python webapp.py
