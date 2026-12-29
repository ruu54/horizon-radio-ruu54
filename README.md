# Horizon Radio (ruu54)

Custom **AI Radio DJ & Voice-Overs** Chrome MV3 extension for **YouTube Music** (`ruu54` build, v1.2.0). Zero build step — load directly in Chrome-based desktop browsers and Microsoft Edge Canary on Android.

## Custom Features in This Build

- **Radio Studio** includes a mobile player strip, an audio-reactive meter, a sleep timer, manual or automatic saving, and light and dark themes. Swipe the section tabs horizontally on small screens.

- **Musical Station Jingles (Lyria 3 + DSP auto-finishing)** — generate custom sung station IDs (`lyria-3-clip-preview`) or spoken IDs with optional custom lyrics/tagline and style, trimmed and smoothed to ≤ 12 s / 1 MB via Web Audio DSP. Includes a **Queue jingle for next break** button and gapless YouTube Music end-of-song transition support.
- **Independent Randomized Timing** — separate **Randomize frequency** (1–4 songs) and **Randomize length** (Short / Medium / Long / Deep conversation) toggles, plus adjustable topic and news subject probabilities with equal defaults.
- **Mid-Song Drop-Ins** — occasional song-related DJ commentary over ducked music (`0.22` bed) without pausing the track, with a colored speech segment on the YouTube Music progress bar. Default randomized **1–3 songs** (adjustable from `0` Off to `8`).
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

**Android target — Microsoft Edge Canary.** Version 1.2.0 was checked in mobile browser emulation. This is the only Android browser recommended for this build, including the ChatGPT sign-in flow. Other Android browsers may lack working passkey sign-in or extension sideloading support.

### Install Horizon Radio on Edge Canary

1. Install [Microsoft Edge Canary](https://play.google.com/store/apps/details?id=com.microsoft.emmx.canary) from Google Play.
2. Download the signed **`horizon-radio-ruu54-v1.2.0-edge.crx`** from [the v1.2.0 release](https://github.com/ruu54/horizon-radio-ruu54/releases/tag/v1.2.0-ruu54).
3. In Edge Canary, open **Settings → About Microsoft Edge** and tap the version/build number repeatedly (about five times) to unlock **Developer options**. Return to the main Settings list; Developer options may not appear in search.
4. Open **Developer options → Extension install by crx**, then select the downloaded `.crx` file.
5. Open [YouTube Music](https://music.youtube.com/) in Edge Canary. Leave desktop site mode off; the floating Radio pill provides Settings and Call/SMS.
6. Configure your script and speech providers in Horizon Radio's settings. Use your normal sign-in method; do not disable account security to log in.

### Important Mobile Tips

- **Desktop site is no longer required.** Use native mobile mode and the floating Radio controls.
- **API providers on phone:** Use Gemini or Sign in with ChatGPT (scripts), plus Gemini, ElevenLabs, Azure Speech or Google Cloud TTS for speech. Local TTS requires a reachable server; the phone's `127.0.0.1` is not your desktop.
- **Background playback:** If Android suspends the browser, allow background activity for Edge Canary in Android settings.
- **Updating later:** The v1.2.0 CRX uses a new signing key. Disable earlier installations to avoid two DJs running at once. Keep your existing settings available until you have configured the new installation.
- Edge Canary is a pre-release browser; its settings and extension support may change in future builds.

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
