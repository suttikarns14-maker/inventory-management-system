@echo off
rem Wipe the practice database and copy the real one into it again.
setlocal
set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"

if /i not "%~1"=="nopause" (
  echo This replaces ALL practice data with a fresh copy of the real system.
  echo The real system is not changed.
  pause
)

rem Copy into a new database first: the old practice data is only replaced once the whole copy worked.
echo Copying real data into inventory_sandbox...
docker exec inventory_db psql -q -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS inventory_sandbox_new WITH (FORCE)" -c "CREATE DATABASE inventory_sandbox_new" >nul
if errorlevel 1 goto copy_failed
docker exec inventory_db sh -c "set -o pipefail; pg_dump -U postgres -d inventory_db | psql -q -U postgres -d inventory_sandbox_new -v ON_ERROR_STOP=1" >nul
if errorlevel 1 goto copy_failed
docker exec inventory_db psql -q -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS inventory_sandbox WITH (FORCE)" -c "ALTER DATABASE inventory_sandbox_new RENAME TO inventory_sandbox" >nul
if errorlevel 1 goto replace_failed
echo Done.
if /i not "%~1"=="nopause" pause
exit /b 0

:copy_failed
docker exec inventory_db psql -q -U postgres -d postgres -c "DROP DATABASE IF EXISTS inventory_sandbox_new WITH (FORCE)" >nul 2>&1
echo Copy failed. The old practice data, if any, was not changed. Is Docker Desktop running?
if /i not "%~1"=="nopause" pause
exit /b 1

:replace_failed
echo The copy worked, but replacing the old practice data failed. Run reset-sandbox.bat again.
if /i not "%~1"=="nopause" pause
exit /b 1
