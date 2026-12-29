"""Create an installable ZIP with portable (forward slash) entry names."""
from pathlib import Path
import json, zipfile

root = Path(__file__).resolve().parents[1]
version = json.loads((root / "manifest.json").read_text())["version"]
out = root / f"horizon-radio-ruu54-v{version}.zip"
files = [root / name for name in ("manifest.json", "icon.png", "banner.png", "service-worker-loader.js", "studio.css")]
for folder in ("assets", "src"):
    files.extend(path for path in (root / folder).rglob("*") if path.is_file())
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(files):
        archive.write(path, path.relative_to(root).as_posix())
with zipfile.ZipFile(out) as archive:
    assert archive.testzip() is None
    assert all("\\" not in name for name in archive.namelist())
    assert "manifest.json" in archive.namelist()
    manifest = json.loads(archive.read("manifest.json"))
    for script in manifest["content_scripts"]:
        for name in script.get("js", []) + script.get("css", []):
            assert name in archive.namelist(), name
print(out)
