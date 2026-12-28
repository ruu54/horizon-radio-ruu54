# Local TTS Servers for Horizon Radio

Run free DJ voices locally with zero TTS API credits. Both servers expose an OpenAI-compatible API (`/v1/audio/voices`, `/v1/models`, `/v1/audio/speech`) and work with **Horizon Radio → Settings → Advanced → Speech provider: Local**.

## Option 1: Edge TTS (Free, Zero GPU, Best for Indonesian / Japanese / Czech / English)
Requires internet (uses Microsoft Edge's free neural voices) and starts in seconds with zero model downloads.

```powershell
uv run local-tts/edge-tts-server.py
```
Or double-click `start-edge-tts.bat`.

- Default URL: `http://127.0.0.1:5050`
- Model: `edge-tts`
- Output: MP3 (`audio/mpeg`)

## Option 2: Kokoro-82M ONNX (100% Offline, Fast on CPU, Great for English)
No Docker and no `espeak-ng` needed on Windows. On first run it downloads `kokoro-v1.0.onnx` (~310 MB) and `voices-v1.0.bin` (~27 MB) into `local-tts/models/`.

```powershell
uv run local-tts/kokoro-server.py
```
Or double-click `start-kokoro.bat`.

For a smaller/faster quantized model:
```powershell
uv run local-tts/kokoro-server.py --int8
```

- Default URL: `http://127.0.0.1:8880`
- Model: `kokoro`
- Output: 24 kHz PCM WAV (`audio/wav`)

> Note: Japanese/other non-English Kokoro voices may require `espeak-ng` depending on your `kokoro-onnx` setup. For Indonesian, Japanese, or Czech out of the box, use **Edge TTS**.

## Option 3: Kokoro-FastAPI (Docker)
If you already run `ghcr.io/remsky/kokoro-fastapi-cpu:latest` on port `8880`, just pick the **Kokoro 82M (CPU · :8880)** preset in Horizon Radio — it works out of the box.

## 1-Click Auto-Start from Horizon Radio Settings (Optional, One-Time Setup)
Chrome extensions cannot run local programs unless registered via Chrome Native Messaging. Run this once with your extension ID (shown under `chrome://extensions`, or copy the exact command from **Settings → Advanced → Copy auto-start setup command**):

```powershell
local-tts\install-autostart.bat <your-extension-id>
```

After reloading the extension in `chrome://extensions`, clicking **Kokoro 82M (CPU · :8880)**, **Edge TTS (Free · :5050)**, or **Test & load local voices** will automatically start the local server silently in the background if it isn't running yet.

Logs are written to `local-tts/edge-tts.log` and `local-tts/kokoro.log`.

## Setup in Horizon Radio
1. Start either server above.
2. Open **Settings → Advanced**.
3. Pick **Kokoro 82M (CPU · :8880)** or **Edge TTS (Free · :5050)**.
4. Click **Test & load local voices**.
5. Pick your Primary host (and Co-host for Dual DJ) in **Settings → General**.
