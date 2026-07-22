@echo off
setlocal enabledelayedexpansion

for /F %%a in ('echo prompt $E ^| cmd') do set "ESC=%%a"

title RM-BG — Setup & Dev Server
cls

echo %ESC%[36m============================================%ESC%[0m
echo %ESC%[36m  RM-BG — Setup ^& Dev Server%ESC%[0m
echo %ESC%[36m============================================%ESC%[0m
echo.

:: ── Check Node.js ──────────────────────────
where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
  echo %ESC%[31m[x] Node.js tidak terinstall.%ESC%[0m
  echo %ESC%[33m    Download dan install dari https://nodejs.org%ESC%[0m
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node --version') do set NODE_VER=%%v
echo %ESC%[32m[✓] Node.js %NODE_VER% terdeteksi%ESC%[0m

:: ── Check npm ──────────────────────────────
where npm >nul 2>&1
if %ERRORLEVEL% neq 0 (
  echo %ESC%[31m[x] npm tidak terinstall.%ESC%[0m
  echo %ESC%[33m    npm seharusnya sudah termasuk dalam Node.js.%ESC%[0m
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('npm --version') do set NPM_VER=%%v
echo %ESC%[32m[✓] npm v%NPM_VER% terdeteksi%ESC%[0m

:: ── Check Git ──────────────────────────────
where git >nul 2>&1
if %ERRORLEVEL% neq 0 (
  echo %ESC%[33m[!] Git tidak terinstall — skip sync GitHub%ESC%[0m
  echo %ESC%[33m    Download dari https://git-scm.com%ESC%[0m
  echo.
  set SKIP_GIT=1
) else (
  for /f "delims=" %%v in ('git --version') do set GIT_VER=%%v
  echo %ESC%[32m[✓] Git !GIT_VER! terdeteksi%ESC%[0m
)
echo.

:: ── Sync from GitHub ───────────────────────
if "%SKIP_GIT%"=="" (
  echo %ESC%[36m[→] Menarik kode terbaru dari GitHub...%ESC%[0m
  git pull origin main 2>&1
  if %ERRORLEVEL% equ 0 (
    echo %ESC%[32m[✓] Repository sudah yang terbaru%ESC%[0m
  ) else (
    echo %ESC%[33m[!] Gagal sync — mungkin ada conflict atau offline%ESC%[0m
  )
  echo.
)

:: ── Install dependencies ───────────────────
if not exist "node_modules\" (
  echo %ESC%[36m[→] Menginstall dependencies...%ESC%[0m
  call npm install
  if !ERRORLEVEL! neq 0 (
    echo %ESC%[31m[x] Gagal menginstall dependencies%ESC%[0m
    echo.
    pause
    exit /b 1
  )
  echo %ESC%[32m[✓] Dependencies terinstall%ESC%[0m
) else (
  echo %ESC%[32m[✓] Dependencies sudah terinstall%ESC%[0m
)
echo.

:: ── Start dev server ───────────────────────
echo %ESC%[36m[→] Menjalankan dev server...%ESC%[0m
echo.
call npm run dev

:: ── After server closes ────────────────────
echo.
echo %ESC%[33m[!] Dev server telah berhenti.%ESC%[0m
echo.
pause
