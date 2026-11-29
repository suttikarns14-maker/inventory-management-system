@echo off
rem Wipe the practice database and copy the real one into it again.
setlocal
set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"

if /i not "%~1"=="nopause" (
  echo This replaces ALL practice data with a fresh copy of the real system.
  echo The real system is not changed.
  pause
)

echo Copying real data into inventory_sandbox...
docker exec inventory_db sh -c "psql -q -U postgres -d postgres -c 'DROP DATABASE IF EXISTS inventory_sandbox WITH (FORCE)' -c 'CREATE DATABASE inventory_sandbox' && pg_dump -U postgres -d inventory_db | psql -q -U postgres -d inventory_sandbox" >nul
if errorlevel 1 (
  echo Copy failed. Is Docker Desktop running?
  if /i not "%~1"=="nopause" pause
  exit /b 1
)
echo Done.
if /i not "%~1"=="nopause" pause
