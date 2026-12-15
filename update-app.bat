@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist .git goto build
git status --short || goto error
git rev-parse --verify "@{upstream}" >nul 2>nul
if errorlevel 1 goto build
git pull --ff-only || goto error
:build
call npm ci --include=dev --no-audit --no-fund || goto error
call npm run build || goto error
echo Built successfully. Reopen Poser online and confirm the update. Restart for server changes.
pause
exit /b 0
:error
echo Update failed. Check output above.
pause
exit /b 1
