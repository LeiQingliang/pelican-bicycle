import gzip
import hashlib
from html.parser import HTMLParser
import json
import re
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from scripts import build


class Page(HTMLParser):
    def __init__(self, data):
        super().__init__()
        self.ids = []
        self.controls = []
        self.urls = []
        self.feed(data)

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        for key in ("aria-controls", "aria-labelledby", "aria-describedby"):
            self.controls.extend(attrs.get(key, "").split())
        if tag == "script" and "src" in attrs:
            self.urls.append(attrs["src"])
        if tag == "link" and attrs.get("rel") in ("icon", "stylesheet"):
            self.urls.append(attrs["href"])


class Distribution(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.site = Path(cls.temp.name) / "site"
        cls.offline = build.assemble(cls.site)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_shipping_page_has_valid_control_targets(self):
        for page in (self.offline.decode(), (self.site / "index.html").read_text(encoding="utf8")):
            with self.subTest(online="<script defer" in page):
                doc = Page(page)
                self.assertEqual(len(doc.ids), len(set(doc.ids)))
                self.assertFalse(set(doc.controls) - set(doc.ids))
                self.assertNotRegex(page, r"\{\{(?:STYLES|RENDERER|GAME|COVER|ICON)\}\}")

    def test_online_assets_match_their_content_hashes(self):
        doc = Page((self.site / "index.html").read_text(encoding="utf8"))
        css_path, = self.site.glob("assets/*.css")
        cover_name, = re.findall(r"url\('(coast\.[0-9a-f]+\.webp)'\)", css_path.read_text(encoding="utf8"))
        urls = doc.urls + ["assets/" + cover_name]
        self.assertEqual(len(urls), 5)
        for url in urls:
            self.assertTrue(url.startswith("assets/"))
            file_hash = hashlib.sha256((self.site / url).read_bytes()).hexdigest()
            self.assertTrue(file_hash.startswith(Path(url).name.split(".")[-2]))
        self.assertTrue(all(url.startswith("data:") for url in Page(self.offline.decode()).urls))

    def test_gesture_parts_reconstruct_the_original_model_and_both_runtimes(self):
        asset_dir = self.site / "gesture-assets"
        manifest = (asset_dir / "packs.mjs").read_text(encoding="utf8")
        packs = json.loads(manifest.split("export const packs = ", 1)[1].strip().rstrip(";"))
        part_size = int(re.search(r"partSize = (\d+)", manifest)[1])
        expected_parts = set()
        for pack in packs.values():
            names = [f"{pack['prefix']}-{i}.bin" for i in range((pack["gzipBytes"] + part_size - 1) // part_size)]
            expected_parts.update(names)
            chunks = [ (asset_dir / "packed" / name).read_bytes() for name in names ]
            self.assertEqual([hashlib.sha256(chunk).hexdigest() for chunk in chunks], pack["partSha256"])
            self.assertTrue(all(len(chunk) == part_size for chunk in chunks[:-1]))
            packed = b"".join(chunks)
            self.assertEqual(len(packed), pack["gzipBytes"])
            raw = gzip.decompress(packed)
            self.assertEqual(len(raw), pack["rawBytes"])
            self.assertEqual(hashlib.sha256(raw).hexdigest(), pack["sha256"])
            self.assertEqual(raw, (asset_dir / pack["path"]).read_bytes())
        self.assertEqual(expected_parts, {f.name for f in (asset_dir / "packed").iterdir()})

    def test_offline_package_and_published_checksum(self):
        archive = self.site / "downloads/pelican-bicycle.zip"
        checksum, name = (archive.parent / "SHA256SUMS.txt").read_text().split()
        self.assertEqual(name, archive.name)
        self.assertEqual(checksum, hashlib.sha256(archive.read_bytes()).hexdigest())
        with ZipFile(archive) as bundle:
            self.assertIsNone(bundle.testzip())
            self.assertEqual(bundle.read("index.html"), self.offline)
            files = [f for f in (self.site / "gesture-assets").rglob("*") if f.is_file()]
            expected = {f.relative_to(self.site).as_posix() for f in files}
            self.assertEqual(set(bundle.namelist()), expected | {"index.html", "README.txt", build.NOTICE})
            for name in expected:
                self.assertEqual(bundle.read(name), (self.site / name).read_bytes())

    def test_build_is_repeatable(self):
        other = Path(self.temp.name) / "second"
        self.assertEqual(build.assemble(other), self.offline)
        for item in ("index.html", "downloads/SHA256SUMS.txt"):
            self.assertEqual((self.site / item).read_bytes(), (other / item).read_bytes())


if __name__ == "__main__":
    unittest.main()
