@echo off
title ShelfWise Library Management System Server
color 0A
cls
echo =======================================================================
echo          SHELFWISE LIBRARY MANAGEMENT SYSTEM
echo          Techno Main Salt Lake Central Library System
echo =======================================================================
echo.
echo Checking Python environment...
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in your system PATH.
    echo Please install Python 3.8+ from https://www.python.org/
    pause
    exit /b 1
)

echo [1/2] Initializing SQLite database...
python -c "import database; database.init_db(); print('Database verified and initialized successfully.')"
if errorlevel 1 (
    echo [ERROR] Failed to initialize database.
    pause
    exit /b 1
)

echo [2/2] Starting ShelfWise Web & REST API Server on port 8000...
echo.
echo -----------------------------------------------------------------------
echo  Web Application:   http://localhost:8000
echo  REST API Endpoint: http://localhost:8000/api/health
echo  Database Storage:  library.db (SQLite)
echo.
echo  *** IMPORTANT: KEEP THIS COMMAND PROMPT WINDOW OPEN! ***
echo  This window is running the backend server. If you close it,
echo  the website will show "Server Offline".
echo -----------------------------------------------------------------------
echo.

:: Open browser after 1.5s delay so the server socket is fully listening
start /b "" powershell -Command "Start-Sleep -Milliseconds 1500; Start-Process 'http://localhost:8000'"

python server.py 8000
pause
