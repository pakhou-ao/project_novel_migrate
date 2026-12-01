@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "NO_ADMIN=0"
set "DRY_RUN=0"
for %%A in (%*) do (
  if /I "%%~A"=="--no-admin" set "NO_ADMIN=1"
  if /I "%%~A"=="--dry-run" set "DRY_RUN=1"
)

:: 1. Self-elevate to Administrator via UAC unless --no-admin is passed
if "%NO_ADMIN%"=="0" (
  net session >nul 2>&1
  if errorlevel 1 (
    echo [start-nagi] Requesting Administrator privileges via UAC...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b %errorlevel%
  )
)

:: 2. Restore workspace root directory (UAC RunAs defaults to System32)
cd /d "%~dp0"
echo [start-nagi] Workspace: %CD%

:: 3. Check npm.cmd availability
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo [start-nagi] ERROR: npm.cmd not found in PATH.
  if "%DRY_RUN%"=="0" pause
  exit /b 1
)

:: 4. Refresh Gemini Web Drive Packs first
echo [start-nagi] Syncing Gemini Web Drive packs...
if "%DRY_RUN%"=="1" goto :dry_sync
call npm.cmd run gemini:sync
if errorlevel 1 echo [start-nagi] WARNING: gemini:sync returned %errorlevel%, continuing startup...
goto :check_port

:dry_sync
echo [dry-run] call npm.cmd run gemini:sync

:check_port
:: 5. Check if port 5180 is already listening before launching Vite
set "PORT_BUSY=0"
for /f "delims=" %%L in ('netstat -ano ^| findstr /C:":5180 " ^| findstr /C:"LISTENING"') do set "PORT_BUSY=1"

if "%PORT_BUSY%"=="1" (
  echo [start-nagi] Port 5180 is already LISTENING; skipping duplicate Vite launch.
  goto :launch_watcher
)

echo [start-nagi] Launching Window 1: Vite Dev Server 5180...
if "%DRY_RUN%"=="1" goto :dry_vite
start "Nagi [1/2] Vite Dev Server 5180" cmd /k "cd /d "%CD%" && npm.cmd run inspect"
goto :launch_watcher

:dry_vite
echo [dry-run] start "Nagi [1/2] Vite Dev Server 5180" cmd /k "cd /d "%CD%" && npm.cmd run inspect"

:launch_watcher
:: 6. Launch Gemini Lane Watcher in Window 2
echo [start-nagi] Launching Window 2: Gemini Lane Watcher...
if "%DRY_RUN%"=="1" goto :dry_watch
start "Nagi [2/2] Gemini Lane Watcher" cmd /k "cd /d "%CD%" && npm.cmd run gemini:watch"
goto :open_browser

:dry_watch
echo [dry-run] start "Nagi [2/2] Gemini Lane Watcher" cmd /k "cd /d "%CD%" && npm.cmd run gemini:watch"

:open_browser
:: 7. Open localhost:5180 under normal user shell via explorer.exe
if "%DRY_RUN%"=="1" goto :dry_browser
timeout /t 2 /nobreak >nul
explorer.exe "http://localhost:5180"
goto :done

:dry_browser
echo [dry-run] timeout /t 2 /nobreak ^>nul ^&^& explorer.exe "http://localhost:5180"

:done
echo [start-nagi] Done.
exit /b 0
