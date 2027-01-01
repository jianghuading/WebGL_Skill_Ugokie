import tempfile
import unittest
from pathlib import Path

from PIL import Image

from tools.check_skin import check_atlas, check_tracks


class SkinTest(unittest.TestCase):
    def test_atlas(self):
        with tempfile.TemporaryDirectory() as tmp:
            base, skin = (Path(tmp) / name for name in ("base.png", "skin.png"))
            Image.new("RGBA", (3, 2), (0, 0, 0, 127)).save(base)
            Image.new("RGBA", (3, 2), (200, 30, 40, 127)).save(skin)
            self.assertEqual(check_atlas(base, skin), (3, 2))
            Image.new("RGBA", (3, 2), (0, 0, 0, 128)).save(skin)
            with self.assertRaisesRegex(ValueError, "alpha changed"):
                check_atlas(base, skin)
            Image.new("RGB", (2, 3)).save(skin)
            with self.assertRaisesRegex(ValueError, "size changed"):
                check_atlas(base, skin)

    def test_tracks(self):
        actions = {"walk": {"frames": 2}, "hit": {"frames": 1}}
        tracks = {"walk": [[0, 1], [1, 2]]}
        self.assertEqual(check_tracks(actions, tracks, ["walk"]), 2)
        with self.assertRaisesRegex(ValueError, "missing"):
            check_tracks(actions, tracks)
        for rows in ([[0]], [[0], [1, 2]], [[0], [float("nan")]], [[], []]):
            with self.assertRaises(ValueError):
                check_tracks(actions, {"walk": rows}, ["walk"])
