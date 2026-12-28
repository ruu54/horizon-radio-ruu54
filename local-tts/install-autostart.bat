@echo off
setlocal EnableExtensions

set "EXT_ID=%~1"
if "%EXT_ID%"=="" (
  set /p "EXT_ID=Enter Horizon Radio Extension ID (from chrome://extensions): "
)
if "%EXT_ID%"=="" (
  echo Extension ID cannot be empty.
  exit /b 1
)

for /f "delims=" %%i in ('uv python find 3.11') do set "PY_EXE=%%i"
if "%PY_EXE%"=="" (
  echo Could not find Python 3.11 via uv. Run: uv python install 3.11
  exit /b 1
)

set "DIR=%~dp0"
if "%DIR:~-1%"=="\" set "DIR=%DIR:~0,-1%"
set "BAT_PATH=%DIR%\native-host.bat"
set "MANIFEST_PATH=%DIR%\com.horizonradio.localtts.json"

(
  echo @echo off
  echo "%PY_EXE%" "%%~dp0native-host.py" %%*
) > "%BAT_PATH%"

"%PY_EXE%" -c "import json,sys; p=sys.argv[1]; m=sys.argv[2]; e=sys.argv[3]; open(m,'w',encoding='utf-8').write(json.dumps({'name':'com.horizonradio.localtts','description':'Horizon Radio Local TTS auto-launcher','path':p,'type':'stdio','allowed_origins':['chrome-extension://'+e+'/']},indent=2))" "%BAT_PATH%" "%MANIFEST_PATH%" "%EXT_ID%"
if errorlevel 1 (
  echo Failed to write native messaging manifest.
  exit /b 1
)

reg add "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.horizonradio.localtts" /ve /t REG_SZ /d "%MANIFEST_PATH%" /f >nul
reg add "HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.horizonradio.localtts" /ve /t REG_SZ /d "%MANIFEST_PATH%" /f >nul
reg add "HKCU\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\com.horizonradio.localtts" /ve /t REG_SZ /d "%MANIFEST_PATH%" /f >nul

echo.
echo Installed Horizon Radio Local TTS auto-start host!
echo   Manifest: %MANIFEST_PATH%
echo   Host bat: %BAT_PATH%
echo   Origin:   chrome-extension://%EXT_ID%/
echo.
echo Reload the extension in chrome://extensions, then click Kokoro or Edge TTS in Settings ^> Advanced.
endlocal
