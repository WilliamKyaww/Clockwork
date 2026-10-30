@echo off
rem Runs Clockwork's web app in one click: installs what is missing, builds the
rem interface, starts the server and opens it in the browser. If Clockwork is
rem already running, it only opens the browser. Close this window to stop it.
setlocal
cd /d "%~dp0"
title Clockwork
if not defined CLOCKWORK_PORT set "CLOCKWORK_PORT=4545"
set "URL=http://127.0.0.1:%CLOCKWORK_PORT%"

if "%~1"=="--open-when-ready" goto open_when_ready

curl -s -f -o nul --max-time 2 "%URL%/api/system/status"
if not errorlevel 1 goto open_now

where node >nul 2>nul
if errorlevel 1 goto no_node
node -e "const [a, b] = process.versions.node.split('.').map(Number); process.exit(a > 24 || (a === 24 && b >= 11) ? 0 : 1)"
if errorlevel 1 goto old_node

where pnpm >nul 2>nul
if errorlevel 1 goto no_pnpm

echo Getting Clockwork ready...
call pnpm install --frozen-lockfile
if errorlevel 1 goto failed
call pnpm build
if errorlevel 1 goto failed

echo.
echo Clockwork is starting at %URL%. Close this window to stop it.
echo.
start "" /b cmd /c call "%~f0" --open-when-ready
call pnpm start
if errorlevel 1 goto failed
exit /b 0

:open_when_ready
for /l %%i in (1,1,60) do (
  curl -s -f -o nul --max-time 2 "%URL%/api/system/status" && goto open_now
  ping -n 2 127.0.0.1 >nul
)
exit /b 1

:open_now
if not defined CLOCKWORK_NO_BROWSER start "" "%URL%"
exit /b 0

:no_node
echo Clockwork needs Node 24.11 or later, and Node was not found.
echo Install it from https://nodejs.org, then run this again.
goto stop

:old_node
echo Clockwork needs Node 24.11 or later. Install it from https://nodejs.org, then run this again.
goto stop

:no_pnpm
echo Clockwork needs pnpm, and it was not found. To turn it on, run this once:
echo     corepack enable
goto stop

:failed
echo.
echo Clockwork stopped with an error. The messages above say why.

:stop
echo.
pause
exit /b 1
