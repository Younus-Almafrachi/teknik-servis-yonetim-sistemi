@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FIXPRO - Teknik Servis Yonetim Sistemi

echo ==================================================
echo   FIXPRO - Teknik Servis Yonetim Sistemi
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Bu bilgisayarda Node.js kurulu degil.
  echo Lutfen https://nodejs.org adresinden Node.js 22 veya uzeri surumu indirin.
  echo.
  pause
  exit /b 1
)

for /f "tokens=1 delims=v." %%v in ('node -v') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo [UYARI] Mevcut Node.js surumu: 
  node -v
  echo FIXPRO yerlesik SQLite destegi icin Node.js 22.5+ gerektirir.
  echo Lutfen https://nodejs.org adresinden guncel surumu yukleyin.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [1/2] Gerekli paketler yukleniyor...
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo [HATA] Paket yukleme basarisiz oldu. Internet baglantinizi kontrol edin.
    pause
    exit /b 1
  )
)

echo [2/2] Sunucu baslatiliyor: http://localhost:3000
echo Kapatmak icin bu pencereyi kapatabilir veya Ctrl+C tuslarina basabilirsiniz.
echo.

start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
node server.js

if errorlevel 1 (
  echo.
  echo [HATA] Sunucu calisirken hata olustu. Port 3000 baska bir program tarafindan kullaniliyor olabilir.
  pause
)
