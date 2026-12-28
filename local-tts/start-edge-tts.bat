@echo off
title Horizon Radio - Edge TTS Server (:5050)
uv run --python 3.11 "%~dp0edge-tts-server.py"
pause
