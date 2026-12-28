# /// script
# requires-python = ">=3.10"
# dependencies = [
#   "aiohttp>=3.9",
#   "edge-tts>=7.0",
# ]
# ///
"""Lightweight OpenAI-compatible Edge TTS proxy server for Horizon Radio.

Run with:
    uv run local-tts/edge-tts-server.py
"""

import argparse
from aiohttp import web
import edge_tts

CURATED_VOICES = [
    "en-US-GuyNeural",
    "en-US-AriaNeural",
    "en-US-JennyNeural",
    "en-US-ChristopherNeural",
    "en-GB-SoniaNeural",
    "en-GB-RyanNeural",
    "id-ID-GadisNeural",
    "id-ID-ArdiNeural",
    "ja-JP-NanamiNeural",
    "ja-JP-KeitaNeural",
    "cs-CZ-VlastaNeural",
    "cs-CZ-AntoninNeural",
]

_voice_cache = None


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


def speed_to_rate(speed) -> str:
    try:
        pct = round((float(speed) - 1.0) * 100)
    except (TypeError, ValueError):
        pct = 0
    pct = max(-50, min(100, pct))
    return f"+{pct}%" if pct >= 0 else f"{pct}%"


def format_voice_label(voice: dict) -> str:
    short_name = voice.get("ShortName", "")
    locale = voice.get("Locale", "")
    gender = voice.get("Gender", "")
    friendly = short_name.split("-")[-1].replace("Neural", "") if short_name else ""
    parts = [p for p in [friendly, locale, gender] if p]
    return " · ".join(parts) if parts else short_name


async def load_voices():
    global _voice_cache
    if _voice_cache is not None:
        return _voice_cache
    raw = await edge_tts.list_voices()
    priority = {name: i for i, name in enumerate(CURATED_VOICES)}
    raw_sorted = sorted(
        raw,
        key=lambda v: (
            priority.get(v.get("ShortName", ""), len(CURATED_VOICES)),
            v.get("Locale", ""),
            v.get("ShortName", ""),
        ),
    )
    _voice_cache = [
        {
            "id": v["ShortName"],
            "name": format_voice_label(v),
            "locale": v.get("Locale", ""),
            "gender": v.get("Gender", ""),
        }
        for v in raw_sorted
        if v.get("ShortName")
    ]
    return _voice_cache


async def health(_request):
    return web.json_response({"status": "ok", "engine": "edge-tts"})


async def list_models(_request):
    return web.json_response({"object": "list", "data": [{"id": "edge-tts", "object": "model"}]})


async def list_voices(_request):
    voices = await load_voices()
    return web.json_response({"voices": voices})


async def create_speech(request):
    try:
        payload = await request.json()
    except Exception:
        return web.json_response({"error": "Invalid JSON body."}, status=400)

    text = str(payload.get("input", "")).strip()
    if not text:
        return web.json_response({"error": "Missing input text."}, status=400)

    voice = str(payload.get("voice") or "en-US-GuyNeural").strip()
    rate = speed_to_rate(payload.get("speed", 1.0))

    audio = bytearray()
    last_exc = None
    for _attempt in range(2):
        audio.clear()
        try:
            communicate = edge_tts.Communicate(text, voice, rate=rate)
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio" and chunk.get("data"):
                    audio.extend(chunk["data"])
            if audio:
                last_exc = None
                break
        except Exception as exc:
            last_exc = exc
    if last_exc is not None:
        return web.json_response({"error": f"Edge TTS failed: {last_exc}"}, status=502)

    if not audio:
        return web.json_response({"error": "Edge TTS returned empty audio."}, status=502)

    return web.Response(body=bytes(audio), content_type="audio/mpeg")


def create_app():
    app = web.Application(middlewares=[cors_middleware], client_max_size=2 * 1024 * 1024)
    app.router.add_get("/health", health)
    app.router.add_get("/v1/models", list_models)
    app.router.add_get("/v1/audio/voices", list_voices)
    app.router.add_post("/v1/audio/speech", create_speech)
    return app


def main():
    parser = argparse.ArgumentParser(description="Horizon Radio Edge TTS server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=5050)
    args = parser.parse_args()
    print(f"Edge TTS server listening on http://{args.host}:{args.port}")
    web.run_app(create_app(), host=args.host, port=args.port, print=None)


if __name__ == "__main__":
    main()
