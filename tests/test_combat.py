import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
from ugokie.combat import load, timeline, MOVES

class Combat(unittest.TestCase):
    def test_events(self):
        for name in MOVES:
            a = timeline(name,{})
            self.assertEqual(a["hits"], [] if name=="guard" else [a["event_ms"]/1000])
            self.assertLess(a["event_ms"],a["active_ms"][1])
        self.assertEqual(timeline("slash",{"ms":[50]*10})["event_ms"],200)

    def test_bad_keys(self):
        for cfg in ({"keys":[5,4,7]}, {"ms":[0]*10}, {"ms":[10]*3}):
            with self.assertRaises(ValueError):
                timeline("kick",cfg)

    def test_sheet(self):
        with TemporaryDirectory() as d:
            p = Path(d)
            im = Image.new("RGBA",(50,20))
            im.save(p/"guard.png")
            with self.assertRaises(ValueError):
                load(p,"guard")
            for i in range(10):
                im.putpixel((i%5*10+4,i//5*10+4),(100,100,100,255))
            im.save(p/"guard.png")
            data,frames=load(p,"guard")
            self.assertEqual(len(frames),10)
            self.assertEqual(len(data["review"]),10)

    def test_triple_drawings(self):
        from ugokie.combat import drawing_plan
        for name in MOVES:
            cfg = drawing_plan(name, 30)
            original = timeline(name, {})
            dense = timeline(name, cfg)
            self.assertEqual(cfg["columns"], 6)
            self.assertEqual(dense["frames"], 30)
            for field in ("seconds", "active_ms", "event_ms", "hits"):
                self.assertEqual(dense[field], original[field])
            for i, ms in enumerate(original["ms"]):
                self.assertEqual(sum(cfg["ms"][3*i:3*i+3]), ms)
        self.assertEqual(drawing_plan("kick", 30)["air"], list(range(7, 25)))
