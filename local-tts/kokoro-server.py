# /// script
# requires-python = ">=3.10"
# dependencies = [
#   "aiohttp>=3.9",
#   "kokoro-onnx>=0.4.7",
#   "soundfile>=0.12",
#   "numpy>=1.26",
# ]
# ///
"""Lightweight OpenAI-compatible Kokoro-82M ONNX server for Horizon Radio (Windows CPU, bundled espeak-ng).

Run with:
    uv run local-tts/kokoro-server.py
    uv run local-tts/kokoro-server.py --int8   # smaller, faster quantized model
"""

import argparse
import asyncio
import io
import pathlib
import urllib.request

from aiohttp import web
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

RELEASE_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
MODELS_DIR = pathlib.Path(__file__).resolve().parent / "models"

CURATED_LABELS = {
    "af_heart": "Heart · US Female (Warm)",
    "af_bella": "Bella · US Female (Bright)",
    "af_sky": "Sky · US Female (Light)",
    "af_nicole": "Nicole · US Female (Soft)",
    "af_sarah": "Sarah · US Female (Clear)",
    "af_nova": "Nova · US Female (Upbeat)",
    "am_michael": "Michael · US Male (Radio)",
    "am_adam": "Adam · US Male (Deep)",
    "am_fenrir": "Fenrir · US Male (Energetic)",
    "am_echo": "Echo · US Male (Smooth)",
    "bf_emma": "Emma · UK Female",
    "bm_george": "George · UK Male",
    "jf_alpha": "Alpha · Japanese Female",
    "jm_kumo": "Kumo · Japanese Male",
}

_state = {
    "kokoro": None,
}


def cors_headers():
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
    }


@web.middleware
async def cors_middleware(request, handler):
    if request.method == "OPTIONS":
        return web.Response(status=204, headers=cors_headers())
    try:
        response = await handler(request)
    except web.HTTPException as exc:
        exc.headers.update(cors_headers())
        raise
    response.headers.update(cors_headers())
    return response


def download_file(filename: str) -> pathlib.Path:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    target = MODELS_DIR / filename
    if target.exists() and target.stat().st_size > 1_000_000:
        return target
    url = f"{RELEASE_BASE}/{filename}"
    tmp = target.with_suffix(target.suffix + ".part")
    print(f"Downloading {filename} from {url} ...", flush=True)

    last_pct = -1

    def report(block_num, block_size, total_size):
        nonlocal last_pct
        if total_size > 0:
            pct = min(100, int(block_num * block_size * 100 / total_size))
            if pct >= last_pct + 10:
                last_pct = pct
                print(f"  {filename}: {pct}%", flush=True)

    urllib.request.urlretrieve(url, tmp, reporthook=report)
    tmp.replace(target)
    print(f"Saved {target}", flush=True)
    return target


def voice_lang(voice: str) -> str:
    prefix = voice[:2].lower()
    if prefix in ("af", "am"):
        return "en-us"
    if prefix in ("bf", "bm"):
        return "en-gb"
    if prefix in ("jf", "jm"):
        return "ja"
    if prefix in ("ef", "em"):
        return "es"
    if prefix == "ff":
        return "fr-fr"
    if prefix in ("hf", "hm"):
        return "hi"
    if prefix in ("if", "im"):
        return "it"
    if prefix in ("pf", "pm"):
        return "pt-br"
    if prefix in ("zf", "zm"):
        return "cmn"
    return "en-us"


def init_engine(use_int8: bool):
    model_file = "kokoro-v1.0.int8.onnx" if use_int8 else "kokoro-v1.0.onnx"
    model_path = download_file(model_file)
    voices_path = download_file("voices-v1.0.bin")
    print(f"Loading {model_file} on CPU...", flush=True)
    _state["kokoro"] = Kokoro(str(model_path), str(voices_path))
    print(f"Loaded {len(_state['kokoro'].get_voices())} voices.", flush=True)


def synthesize_wav(text: str, voice: str, speed: float) -> bytes:
    kokoro = _state["kokoro"]
    speed = max(0.5, min(2.0, float(speed or 1.0)))
    samples, sample_rate = kokoro.create(text, voice=voice, speed=speed, lang=voice_lang(voice))
    buf = io.BytesIO()
    sf.write(buf, np.asarray(samples, dtype=np.float32), sample_rate, format="WAV", subtype="PCM_16")
    return buf.getvalue()


async def health(_request):
    return web.json_response({"status": "ok", "engine": "kokoro-onnx"})


async def list_models(_request):
    return web.json_response({"object": "list", "data": [{"id": "kokoro", "object": "model"}]})


async def list_voices(_request):
    voices = _state["kokoro"].get_voices()
    priority = {name: i for i, name in enumerate(CURATED_LABELS)}
    ordered = sorted(voices, key=lambda v: (priority.get(v, len(CURATED_LABELS)), v))
    items = [{"id": v, "name": CURATED_LABELS.get(v, v)} for v in ordered]
    return web.json_response({"voices": items})


async def create_speech(request):
    try:
        payload = await request.json()
    except Exception:
        return web.json_response({"error": "Invalid JSON body."}, status=400)

    text = str(payload.get("input", "")).strip()
    if not text:
        return web.json_response({"error": "Missing input text."}, status=400)

    voice = str(payload.get("voice") or "af_heart").strip()
    available = _state["kokoro"].get_voices()
    if voice not in available:
        return web.json_response({"error": f"Unknown voice: {voice}"}, status=400)

    try:
        speed = float(payload.get("speed", 1.0))
    except (TypeError, ValueError):
        speed = 1.0

    try:
        wav_bytes = await asyncio.to_thread(synthesize_wav, text, voice, speed)
    except Exception as exc:
        return web.json_response({"error": f"Kokoro TTS failed: {exc}"}, status=500)

    return web.Response(body=wav_bytes, content_type="audio/wav")


def create_app():
    app = web.Application(middlewares=[cors_middleware], client_max_size=2 * 1024 * 1024)
    app.router.add_get("/health", health)
    app.router.add_get("/v1/models", list_models)
    app.router.add_get("/v1/audio/voices", list_voices)
    app.router.add_post("/v1/audio/speech", create_speech)
    return app


def main():
    parser = argparse.ArgumentParser(description="Horizon Radio Kokoro-82M ONNX server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8880)
    parser.add_argument("--int8", action="store_true", help="Use smaller quantized int8 model")
    args = parser.parse_args()
    init_engine(args.int8)
    print(f"Kokoro TTS server listening on http://{args.host}:{args.port}", flush=True)
    web.run_app(create_app(), host=args.host, port=args.port, print=None)


if __name__ == "__main__":
    main()
