"""Chrome Native Messaging host for starting Horizon Radio local TTS servers."""

import json
import pathlib
import shutil
import socket
import struct
import subprocess
import sys

BASE_DIR = pathlib.Path(__file__).resolve().parent
ENGINES = {
    "edge": {"port": 5050, "script": "edge-tts-server.py", "log": "edge-tts.log"},
    "kokoro": {"port": 8880, "script": "kokoro-server.py", "log": "kokoro.log"},
}


def read_message():
    raw_len = sys.stdin.buffer.read(4)
    if len(raw_len) < 4:
        return None
    msg_len = struct.unpack("<I", raw_len)[0]
    if msg_len == 0 or msg_len > 1_048_576:
        return None
    body = sys.stdin.buffer.read(msg_len)
    if len(body) < msg_len:
        return None
    return json.loads(body.decode("utf-8"))


def send_message(payload):
    encoded = json.dumps(payload).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(encoded)))
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()


def is_port_open(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4):
            return True
    except OSError:
        return False


def find_uv():
    found = shutil.which("uv")
    if found:
        return found
    candidate = pathlib.Path.home() / ".local" / "bin" / "uv.exe"
    if candidate.exists():
        return str(candidate)
    return None


def handle(msg: dict) -> dict:
    action = str(msg.get("action") or "start").lower()
    engine = str(msg.get("engine") or "kokoro").lower()
    if engine not in ENGINES:
        return {"ok": False, "error": f"Unknown engine: {engine}"}
    cfg = ENGINES[engine]
    port = cfg["port"]
    url = f"http://127.0.0.1:{port}"

    if action == "status":
        return {"ok": True, "engine": engine, "running": is_port_open(port), "url": url}

    if action != "start":
        return {"ok": False, "error": f"Unknown action: {action}"}

    if is_port_open(port):
        return {"ok": True, "engine": engine, "alreadyRunning": True, "started": False, "url": url}

    uv_exe = find_uv()
    if not uv_exe:
        return {"ok": False, "error": "Could not find uv.exe on this machine."}

    script_path = BASE_DIR / cfg["script"]
    if not script_path.exists():
        return {"ok": False, "error": f"Server script not found: {script_path}"}

    log_path = BASE_DIR / cfg["log"]
    flags = 0
    if sys.platform == "win32":
        flags = (
            getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
            | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
            | getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
        )

    log_file = open(log_path, "ab")
    try:
        proc = subprocess.Popen(
            [uv_exe, "run", "--python", "3.11", str(script_path)],
            cwd=str(BASE_DIR.parent),
            stdin=subprocess.DEVNULL,
            stdout=log_file,
            stderr=subprocess.STDOUT,
            creationflags=flags,
            close_fds=True,
        )
    finally:
        log_file.close()

    return {
        "ok": True,
        "engine": engine,
        "alreadyRunning": False,
        "started": True,
        "pid": proc.pid,
        "url": url,
    }


def main():
    try:
        msg = read_message()
        if msg is None:
            send_message({"ok": False, "error": "No request received."})
            return
        send_message(handle(msg))
    except Exception as exc:
        send_message({"ok": False, "error": str(exc)})


if __name__ == "__main__":
    main()
