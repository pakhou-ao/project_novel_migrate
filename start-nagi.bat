@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "DRY_RUN=0"
for %%A in (%*) do (
  if /I "%%~A"=="--dry-run" set "DRY_RUN=1"
)

:: Restore workspace root directory
cd /d "%~dp0"
echo [start-nagi] Workspace: %CD%

:: Check npm.cmd availability
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo [start-nagi] ERROR: npm.cmd not found in PATH.
  if "%DRY_RUN%"=="0" pause
  exit /b 1
)

:: Check if port 5180 is already listening before launching Vite
set "PORT_BUSY=0"
for /f "delims=" %%L in ('netstat -ano ^| findstr /C:":5180 " ^| findstr /C:"LISTENING"') do set "PORT_BUSY=1"

if "%PORT_BUSY%"=="1" (
  echo [start-nagi] Port 5180 is already LISTENING; skipping duplicate Vite launch.
  goto :open_browser
)

echo [start-nagi] Launching Vite Dev Server 5180...
if "%DRY_RUN%"=="1" goto :dry_vite
start "Nagi Vite Dev Server 5180" cmd /k "cd /d "%CD%" && npm.cmd run inspect"
goto :open_browser

:dry_vite
echo [dry-run] start "Nagi Vite Dev Server 5180" cmd /k "cd /d "%CD%" && npm.cmd run inspect"

:open_browser
if "%DRY_RUN%"=="1" goto :dry_browser
timeout /t 2 /nobreak >nul
explorer.exe "http://localhost:5180"
goto :done

:dry_browser
echo [dry-run] timeout /t 2 /nobreak ^>nul ^&^& explorer.exe "http://localhost:5180"

:done
echo [start-nagi] Done (Drive/PR monitoring is managed by Antigravity Nagi PR Steward).
exit /b 0
