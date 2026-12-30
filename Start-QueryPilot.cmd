@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 with npm and open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  echo Installing QueryPilot dependencies...
  call npm ci
  if errorlevel 1 goto failure
)
echo Starting the development server. Open the localhost link shown below.
call npm run dev
if errorlevel 1 goto failure
exit /b 0
:failure
echo See the message above. Check the Node.js version and README.md.
pause
exit /b 1
