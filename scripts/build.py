"""Build the Pages site and the standalone game with Python 3.11+."""
import argparse
import base64
import hashlib
import os
from pathlib import Path
import shutil
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "src"
BUILD = ROOT / "dist"
NOTICE = "THIRD_PARTY_NOTICES.txt"
UNITS = (
    "core/geometry", "world/path", "world/environment", "world/terrain",
    "world/water", "world/flora", "world/landmarks", "ride/bicycle",
    "rider/plumage", "rider/limbs", "rider/head", "rider/scarf", "world/effects",
    "ride/physics", "ride/camera", "input/controls", "audio/sound", "ui/hud",
    "input/voice", "input/gesture", "ui/controls", "runtime/scene",
)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def asset(site, stem, suffix, data):
    name = f"assets/{stem}.{digest(data)[:16]}.{suffix}"
    (site / name).write_bytes(data)
    return name

def render(template, values):
    for key, value in values.items():
        tag = "{{" + key + "}}"
        if template.count(tag) != 1:
            raise ValueError(f"Expected one {tag} in template")
        template = template.replace(tag, value)
    return template

def source_text(name):
    return (SOURCE / name).read_text(encoding="utf8")

def build_pages(site):
    (site / "assets").mkdir(parents=True)
    cover = (SOURCE / "images/coast.webp").read_bytes()
    vendor = (ROOT / "vendor/three.r187.js").read_text(encoding="utf8")
    app = ("async function startGame() {\n'use strict';\n" +
           "\n".join(source_text(name + ".js") for name in UNITS) +
           "\n}\nstartGame().catch(error => {\n  console.error(error);\n" +
           "  showRenderIssue('场景加载中断。请重新载入，或换用支持图形加速的浏览器。');\n});\n")
    stylesheet = source_text("ui/game.css")
    template = source_text("page.html")
    cover_url = asset(site, "coast", "webp", cover)
    css_url = asset(site, "game", "css", render(stylesheet, {"COVER": Path(cover_url).name}).encode())
    vendor_url = asset(site, "three.r187", "js", vendor.encode())
    app_url = asset(site, "ride", "js", app.encode())
    icon = (SOURCE / "images/pelican.png").read_bytes()
    recovery = source_text("runtime/render-error.js")
    network_recovery = source_text("runtime/network-error.js")
    web = render(template, {
        "STYLES": f'<link rel="stylesheet" href="{css_url}">',
        "RENDERER": f'<script>\n{recovery}{network_recovery}</script>\n<script defer data-entry src="{vendor_url}"></script>',
        "GAME": f'<script defer data-entry src="{app_url}"></script>',
        "ICON": asset(site, "pelican", "png", icon),
    })
    (site / "index.html").write_bytes(web.encode())
    portable_css = render(stylesheet, {"COVER": "data:image/webp;base64," + base64.b64encode(cover).decode("ascii")})
    return render(template, {
        "STYLES": f"<style>\n{portable_css}</style>", "RENDERER": f"<script>\n{vendor}</script>",
        "GAME": f"<script>\n{recovery}\n{app}</script>",
        "ICON": "data:image/png;base64," + base64.b64encode(icon).decode("ascii"),
    }).encode()

def zip_entry(archive, name, data):
    entry = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    # The download parts are already gzip streams; compress only the other entries.
    compression = zipfile.ZIP_STORED if "/packed/" in name else zipfile.ZIP_DEFLATED
    archive.writestr(entry, data, compress_type=compression, compresslevel=6 if compression else None)

def assemble(site):
    portable = build_pages(site)
    for name in [NOTICE, "preview.jpg", ".nojekyll"]:
        shutil.copyfile(ROOT / name, site / name)
    shutil.copytree(ROOT / "gesture-assets", site / "gesture-assets")
    downloads = site / "downloads"
    downloads.mkdir()
    bundle = downloads / "pelican-bicycle.zip"
    with zipfile.ZipFile(bundle, "w") as archive:
        zip_entry(archive, "index.html", portable)
        zip_entry(archive, "README.txt", (ROOT / "docs/offline.txt").read_text(encoding="utf8").encode())
        zip_entry(archive, NOTICE, (site / NOTICE).read_bytes())
        for f in sorted((site / "gesture-assets").rglob("*")):
            if f.is_file():
                zip_entry(archive, f.relative_to(site).as_posix(), f.read_bytes())
    (downloads / "SHA256SUMS.txt").write_bytes(f"{digest(bundle.read_bytes())}  {bundle.name}\n".encode("ascii"))
    return portable

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--update-standalone", action="store_true", help="also update the repository's standalone index.html")
    group.add_argument("--check", action="store_true", help="fail if the tracked standalone index.html is stale")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix=".pelican-build-", dir=ROOT) as scratch:
        stage = Path(scratch) / "site"
        output = assemble(stage)
        snapshot = ROOT / "index.html"
        if args.check and snapshot.read_bytes() != output:
            sys.exit("Standalone page is stale. Run python scripts/build.py --update-standalone.")
        if args.update_standalone:
            tmp = Path(scratch) / "index.html"
            tmp.write_bytes(output)
            os.replace(tmp, snapshot)
        backup = Path(scratch) / "previous"
        if BUILD.exists():
            # Only replace our own build output; preserve unrelated directories.
            if not (BUILD / "downloads/SHA256SUMS.txt").is_file():
                sys.exit(f"Existing {BUILD} is not a game build directory.")
            BUILD.rename(backup)
        try:
            stage.rename(BUILD)
        except OSError:
            if backup.exists():
                backup.rename(BUILD)
            raise
    print("Built dist/index.html and dist/downloads/pelican-bicycle.zip")

if __name__ == "__main__":
    main()
