"""Small geometric fixtures. Never require a user's atlas or network access."""
import hashlib
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from PIL import Image, ImageDraw

from ugokie import auto_fighter as auto


def sheet(vertical=False):
    im = Image.new("RGBA", (460, 320))
    d = ImageDraw.Draw(im)
    d.rectangle((15, 15, 122, 264), fill="navy")
    d.rectangle((115, 180, 196, 208), fill="navy")
    d.line([(281, 25), (275, 75), (216, 75)], fill="navy", width=19, joint="curve")
    d.rectangle((205, 62, 231, 85), fill="#ffc090")
    d.line([(392, 25), (385, 69), (322, 79)], fill="navy", width=16, joint="curve")
    d.rectangle((311, 74, 335, 83), fill="#ffc090")
    d.line([(284, 140), (245, 196), (243, 253)], fill="navy", width=33, joint="curve")
    d.rectangle((209, 238, 261, 261), fill="navy")
    blade = Image.new("RGBA", (120, 36))
    pen = ImageDraw.Draw(blade)
    pen.polygon([(0, 18), (80, 10), (80, 26)], fill="white")
    pen.rectangle((80, 0, 85, 35), fill="gold")
    pen.rectangle((85, 14, 119, 22), fill="navy")
    if vertical:
        blade = blade.transpose(Image.Transpose.ROTATE_90)
    im.paste(blade, (320, 140))
    return im


class AutoFighter(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.src = self.root / "图集.png"
        sheet().save(self.src)

    def args(self, src=None):
        return SimpleNamespace(image=src or self.src, out=None, gif=False, godot=None,
                               inspect=True, facing="auto", pick=[])

    def test_batch(self):
        auto.run(self.args())
        auto.run(self.args())
        for suffix in ("", "-2"):
            out = self.root / ("图集-combat" + suffix)
            cfg = json.loads((out / "rig.json").read_text())
            self.assertEqual(set(cfg["parts"]), set(auto.ROLES))
            self.assertLess(cfg["blade"]["tip"][0], cfg["blade"]["grip"][0])
            self.assertFalse((out / "preview").exists())
            self.assertTrue((out / "calibrate.html").exists())
        args = self.args()
        args.out = self.root
        with self.assertRaisesRegex(ValueError, "new output"):
            auto.run(args)

    def test_flipped_scaled_and_vertical(self):
        for vertical in (False, True):
            im = sheet(vertical).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            im = im.resize((368, 256))
            labels, found = auto.scan(im)
            choices, _ = auto.rank(found)
            self.assertEqual(set(choices), set(auto.ROLES))
            self.assertEqual(choices, auto.rank(list(reversed(found)))[0])
            _, mapping, cfg = auto.auto_rig(im, labels, found, choices, "auto", self.root, {})
            self.assertTrue(mapping["body"]["mirror"])
            self.assertEqual(mapping["blade"]["rotate_ccw"], 90 if vertical else 0)
            self.assertLess(cfg["blade"]["tip"][0], cfg["blade"]["grip"][0])

    def test_round_trip(self):
        edits = {"leg": {"rest.1": [45, 67]}}
        patch = dict(source=self.src.name, sha256=hashlib.sha256(self.src.read_bytes()).hexdigest(),
                     changes=edits)
        path = self.root / "adjust.json"
        path.write_text(json.dumps(patch))
        auto.run(self.args(path))
        out = self.root / "图集-combat"
        self.assertEqual(json.loads((out / "rig.json").read_text())["leg"]["rest"][1], [45, 67])
        self.assertEqual(json.loads((out / "detection.json").read_text("utf8"))["changes"], edits)
        sheet(True).save(self.src)
        with self.assertRaisesRegex(ValueError, "unchanged"):
            auto.run(self.args(path))
        patch["source"] = "../other.png"
        path.write_text(json.dumps(patch))
        with self.assertRaisesRegex(ValueError, "adjacent"):
            auto.run(self.args(path))

    def test_invalid_choices(self):
        labels, found = auto.scan(sheet())
        i = found[0]["id"]
        for override in ({"arm": i, "leg": i}, {"foo": i}, {"leg": 123456}):
            with self.assertRaises(ValueError):
                auto.rank(found, override)
        with self.assertRaisesRegex(ValueError, "Invalid arm marker"):
            auto.auto_rig(sheet(), labels, found, auto.rank(found)[0], "auto", self.root,
                          {"arm": {"rest.1": [1, -1]}})

    def test_missing(self):
        for color in ("white", (0, 0, 0, 0)):
            im = Image.new("RGBA", (100, 160), color)
            ImageDraw.Draw(im).rectangle((20, 20, 80, 140), fill="navy")
            im.save(self.src)
            with self.assertRaisesRegex(ValueError, "Missing separated"):
                auto.run(self.args())
        self.assertFalse((self.root / "图集-combat" / "rig.json").exists())

    def test_matte(self):
        im = Image.new("RGBA", (100, 160), "white")
        ImageDraw.Draw(im).rectangle((20, 20, 80, 140), outline="black", width=3)
        keyed, mode = auto.keyed(im)
        self.assertEqual(mode, "edge-key")
        self.assertEqual(keyed.getpixel((0, 0))[3], 0)
        self.assertEqual(keyed.getpixel((45, 45))[3], 255)
        ImageDraw.Draw(im).rectangle((0, 0, 50, 159), fill="red")
        with self.assertRaises(ValueError):
            auto.keyed(im)

    def test_separate_touching_bounds(self):
        im = Image.new("RGBA", (100, 100))
        d = ImageDraw.Draw(im)
        d.line([(10, 10), (10, 85), (85, 85)], fill="red", width=14)
        d.rectangle((19, 25, 62, 77), fill="blue")
        labels, found = auto.scan(im)
        first = auto.cut(im, labels, found[0], False)
        self.assertEqual(first.getpixel((6, 30))[3], 255)
        self.assertEqual(first.getpixel((20, 30))[3], 0)
