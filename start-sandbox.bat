@echo off
rem Start the practice copy: back-end on 3100, front-end on 4210, database inventory_sandbox.
setlocal
set "ROOT=%~dp0"
rem "mobile" (from start-sandbox-mobile.bat) lets phones on the same Wi-Fi open the front-end.
set "FE_HOST="
if /i "%~1"=="mobile" set "FE_HOST= --host 0.0.0.0"
set "DOCKER_DIR=%LOCALAPPDATA%\Programs\DockerDesktop"
set "PATH=%DOCKER_DIR%\resources\bin;%PATH%"

docker info >nul 2>&1
if not errorlevel 1 goto docker_ready
echo Starting Docker Desktop...
start "" "%DOCKER_DIR%\Docker Desktop.exe"
:wait_docker
timeout /t 3 /nobreak >nul
docker info >nul 2>&1
if errorlevel 1 goto wait_docker
:docker_ready

pushd "%ROOT%backend"
call npm run db:up
if errorlevel 1 (
  echo Database failed to start.
  popd
  pause
  exit /b 1
)
popd

rem First run: create the practice database, but only when the check says it is missing.
rem A failed check must never reset existing practice data.
set "CHECK=SELECT CASE count(*) WHEN 0 THEN 'missing' ELSE 'found' END FROM pg_database WHERE datname = 'inventory_sandbox'"
docker exec inventory_db psql -U postgres -tAc "%CHECK%" | findstr found >nul
if not errorlevel 1 goto sandbox_ready
docker exec inventory_db psql -U postgres -tAc "%CHECK%" | findstr missing >nul
if errorlevel 1 (
  echo Could not check the practice database. Nothing was changed.
  pause
  exit /b 1
)
call "%ROOT%reset-sandbox.bat" nopause
if errorlevel 1 (
  pause
  exit /b 1
)
:sandbox_ready

start "Sandbox BE :3100" /d "%ROOT%backend" cmd /k "set SANDBOX=true&& set PORT=3100&& npm run dev"
start "Sandbox FE :4210" /d "%ROOT%frontend" cmd /k "npx ng serve --configuration sandbox%FE_HOST%"

echo Practice site: http://localhost:4210 (ready in about 30 seconds)
if defined FE_HOST (
  echo On the phone, open the "Network: ... Wi-Fi" address shown in the "Sandbox FE :4210" window.
  echo If Windows Firewall asks, allow Private networks only.
  pause
)
echo To start over with fresh real data, run reset-sandbox.bat
timeout /t 8 >nul
