# ShelfWise Library Management System - PowerShell Launcher
Write-Host "=======================================================================" -ForegroundColor Cyan
Write-Host "         SHELFWISE LIBRARY MANAGEMENT SYSTEM" -ForegroundColor Yellow
Write-Host "         Techno Main Salt Lake Central Library System" -ForegroundColor Gray
Write-Host "=======================================================================" -ForegroundColor Cyan
Write-Host ""

$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    Write-Host "[ERROR] Python was not found in PATH." -ForegroundColor Red
    Write-Host "Please install Python 3.8+ from https://www.python.org/"
    pause
    exit 1
}

Write-Host "[1/2] Initializing SQLite database (library.db)..." -ForegroundColor Green
python -c "import database; database.init_db(); print('Database verified and initialized successfully.')"
if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR] Failed to initialize SQLite database." -ForegroundColor Red
    exit 1
}

Write-Host "[2/2] Starting ShelfWise REST API and Static File Server..." -ForegroundColor Green
Write-Host "Application URL: http://localhost:8000" -ForegroundColor Yellow
Write-Host "Press Ctrl+C to terminate the server." -ForegroundColor Gray
Write-Host ""

# Open browser
Start-Process "http://localhost:8000"

# Run server
python server.py 8000
