@echo off
rem Start PostgreSQL (Docker), back-end (3000) and front-end (4200) for local development.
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

echo Starting database...
pushd "%ROOT%backend"
call npm run db:up
if errorlevel 1 (
  echo Database failed to start.
  popd
  pause
  exit /b 1
)
popd

start "Inventory BE :3000" /d "%ROOT%backend" cmd /k npm run dev
start "Inventory FE :4200" /d "%ROOT%frontend" cmd /k npm start

echo BE: http://localhost:3000/api/v1
echo FE: http://localhost:4200 (ready in about 30 seconds)
timeout /t 5 >nul
