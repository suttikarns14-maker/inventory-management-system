@echo off
rem Start the practice copy: back-end on 3100, front-end on 4210, database inventory_sandbox.
setlocal
set "ROOT=%~dp0"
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
popd

rem First run: create the practice database from the real one.
docker exec inventory_db psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'inventory_sandbox'" | findstr 1 >nul
if errorlevel 1 call "%ROOT%reset-sandbox.bat" nopause

start "Sandbox BE :3100" /d "%ROOT%backend" cmd /k "set SANDBOX=true&& set PORT=3100&& npm run dev"
start "Sandbox FE :4210" /d "%ROOT%frontend" cmd /k npx ng serve --configuration sandbox

echo Practice site: http://localhost:4210 (ready in about 30 seconds)
echo To start over with fresh real data, run reset-sandbox.bat
timeout /t 8 >nul
