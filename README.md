# Horizon Radio (ruu54)

Custom **AI Radio DJ & Voice-Overs** Chrome MV3 extension for **YouTube Music** (`ruu54` build, based on v1.1.8). Zero build step — load directly in Chrome-based desktop and Android browsers.

## Custom Features in This Build

- **Musical Station Jingles (Lyria 3 + DSP auto-finishing)** — generate custom sung station IDs (`lyria-3-clip-preview`) or spoken IDs with optional custom lyrics/tagline and style, trimmed and smoothed to ≤ 12 s / 1 MB via Web Audio DSP. Includes a **Queue jingle for next break** button and gapless YouTube Music end-of-song transition support.
- **Independent Randomized Timing** — separate **Randomize frequency** (1–4 songs) and **Randomize length** (Short / Medium / Long / Deep conversation) toggles, plus equal **20-minute default intervals** across all topics.
- **Mid-Song Drop-Ins** — occasional song-related DJ commentary over ducked music (`0.22` bed) without pausing the track, with a subtle arrow marker above the YouTube Music progress bar. Default randomized **1–3 songs** (adjustable from `0` Off to `8`).
- **Live Studio Call & Studio SMS** — `gemini-live-1` live voice calls with real-time barge-in and native **Play next** song requests, plus a **Studio SMS** tab to send messages/song requests for the next break or air immediately.
- **Sign in with ChatGPT (OAuth 2.0 + PKCE)** — optional script provider using your ChatGPT Plus/Pro plan via `POST /v1/responses` (including `web_search` for News & Weather) while keeping Gemini / ElevenLabs / Local TTS for audio.
- **Local TTS (Kokoro-82M & Edge TTS)** — bundled `uv` Python servers in [`local-tts/`](local-tts/README.md) with Dual DJ WAV/MP3 stitching and optional 1-click Chrome Native Messaging auto-start on Windows.

---

## Install on Desktop (Chrome / Edge / Brave)

1. Download this repo (**Code → Download ZIP** and extract, or `git clone https://github.com/ruu54/horizon-radio-ruu54.git`).
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the extracted folder (the one containing `manifest.json`).
5. Open `https://music.youtube.com`, click the Horizon Radio settings button on the player bar, and configure your API key (Gemini) or **Sign in with ChatGPT** + Speech provider.

---

## Install on Phone (Android)

Download the matching pre-packaged release ZIP from [**Releases**](https://github.com/ruu54/horizon-radio-ruu54/releases) when published, or run `python scripts/package-release.py` from the repository to make **`horizon-radio-ruu54-v1.1.9.zip`**. The package has `manifest.json` at its root and portable forward-slash entry names; GitHub’s automatic source ZIP is not the installable package.

### Option A: Lemur Browser (Recommended)
1. Install **Lemur Browser** from the Google Play Store.
2. Download or generate `horizon-radio-ruu54-v1.1.9.zip` to your phone.
3. Open Lemur Browser → tap the **menu / extensions icon** → **Extensions**.
4. Enable **Developer mode**, choose **Import local extension** (or load `.zip` / `.crx`), and select `horizon-radio-ruu54-v1.1.9.zip`.
5. Go to `https://music.youtube.com`.

### Option B: Kiwi Browser
1. Install **Kiwi Browser** from the Google Play Store.
2. Download or generate `horizon-radio-ruu54-v1.1.9.zip`.
3. Open Kiwi → tap **⋮ (top-right)** → **Extensions** (or go to `kiwi://extensions`).
4. Toggle **Developer mode** on.
5. Tap **+(from .zip/.crx/.user.js)** and select `horizon-radio-ruu54-v1.1.9.zip`.
6. Go to `https://music.youtube.com`.

### Important Mobile Tips
- **Desktop site is no longer required.** Leave the browser in mobile mode. Use the floating Radio pill (settings and Call/SMS) to configure your station. Desktop mode still uses the regular player-bar controls. Mobile playback and provider availability depend on the browser.
- **API providers on phone:** Use **Gemini** (API key) or **Sign in with ChatGPT** (scripts) + **Gemini / ElevenLabs** (TTS). **Local TTS (`127.0.0.1`) only runs on desktop** unless you host a TTS server on your local network and enter its LAN URL.
- **Background playback:** Allow background activity / disable battery optimization for Lemur or Kiwi Browser in Android settings so audio doesn't pause when the screen locks.
- **Updating later:** Download the newer release `.zip`, remove the old unpacked extension, and load the new `.zip`.

### iPhone / iOS Note
iOS Safari and iOS Chrome do not support sideloading unpacked Chrome MV3 extensions directly. On iPhone, use a desktop browser or Android device to run Horizon Radio.

---

## Local TTS Quick Start (Desktop)

See [`local-tts/README.md`](local-tts/README.md) for full details. On Windows with `uv` installed:
- Double-click **`start-local-tts.bat`** to start both **Edge TTS** (`http://127.0.0.1:5050`, free neural voices for English/Indonesian/Japanese/Czech) and **Kokoro-82M** (`http://127.0.0.1:8880`, offline CPU ONNX).
- For optional 1-click auto-start from **Settings → Advanced**, run `local-tts\install-autostart.bat <your-extension-id>` once and reload the extension.

---

## Privacy & Security

- This repository contains **no API keys, passwords, OAuth tokens, or personal data**.
- All API keys (Gemini, ElevenLabs), ChatGPT OAuth tokens, custom jingles, and settings are stored strictly locally in your browser's `chrome.storage.local`.
- Requests go directly from your browser to the providers you configure (Google Gemini, OpenAI, ElevenLabs, or your local TTS server).
