@echo off
title Horizon Radio - Local TTS Launcher
echo Starting Horizon Radio local TTS servers...
echo   Edge TTS  : http://127.0.0.1:5050
echo   Kokoro 82M: http://127.0.0.1:8880
echo.
start "Horizon Radio - Edge TTS (:5050)" /min cmd /c uv run --python 3.11 "%~dp0local-tts\edge-tts-server.py"
start "Horizon Radio - Kokoro (:8880)" /min cmd /c uv run --python 3.11 "%~dp0local-tts\kokoro-server.py"
echo Both servers are launching in minimized windows.
echo Close those windows to stop them.
timeout /t 5 >nul
