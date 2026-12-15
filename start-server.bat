@echo off
setlocal
cd /d "%~dp0" || exit /b 1
call npm ci --include=dev --no-audit --no-fund || goto error
call npm run build || goto error
node scripts/start.mjs || goto error
exit /b 0
:error
echo Poser could not start. See README.md.
pause
exit /b 1
