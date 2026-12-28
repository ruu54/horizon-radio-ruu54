@echo off
title Horizon Radio - Kokoro-82M TTS Server (:8880)
uv run --python 3.11 "%~dp0kokoro-server.py"
pause
