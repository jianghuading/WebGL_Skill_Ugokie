"""python -m unittest discover -s tests   （ネットワークも API キーも不要）"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tests import mannequin  # noqa: E402
from ugokie import expressions, providers  # noqa: E402
from ugokie.align import align_all  # noqa: E402
from ugokie.cli import main  # noqa: E402
from ugokie.layers import Layer, load_rgba, merge, split_rows, split_sides  # noqa: E402
from ugokie.parts import arms_meet, as_drawn, fill_behind_face, lift_hands, to_parts, without  # noqa: E402
from ugokie.providers import ProviderError, RawLayer  # noqa: E402
from ugokie.split import PASSES, NeedsNames, Splitter  # noqa: E402

_folder = tempfile.TemporaryDirectory()
FIGURE = Path(_folder.name)
mannequin.write(FIGURE)
SIZE = mannequin.SIZE


def drawn(name):
    return load_rgba(FIGURE / f"{name}.png")


def blank(size=(200, 200)):
    return Image.new("RGBA", size, (0, 0, 0, 0))


def alpha(image):
    return np.asarray(image)[..., 3]


class PerfectModel(providers.Provider):
    """既知の人形のレイヤーを切り抜いて、完璧なレイヤーモデルのように答える。"""

    id = "perfect"
    follows_order = True

    def __init__(self):
        self.calls = []

    def split(self, image, slots):
        names = [s.name for s in slots]
        which = next(k for k, v in PASSES.items() if [s.name for s in v] == names)
        self.calls.append(which)
        flat = Image.open(FIGURE / "flat.jpg").convert("RGB")
        if which == "figure":
            region = (0, 0, *SIZE)
        else:
            # 縮小した元絵と照合して、切り抜き位置を探す。
            region = self.locate(image, flat)
        self.region = region
        out = []
        for name in names:
            stack = {"background": [], "context": [], "head": ["face", "eye_white", "iris", "highlight", "lash_lower", "lash_upper",
                     "nose_mouth", "brows", "hair_side", "hair_front", "ahoge"], "body": ["body", "skirt", "collar"],
                     "hair_front": ["hair_front", "ahoge"], "headwear": []}.get(name, [name])
            full = Image.new("RGBA", SIZE, (0, 0, 0, 0))
            for item in stack:
                full.alpha_composite(drawn(item))
            x, y, w, h = region
            out.append(RawLayer(full.crop((x, y, x + w, y + h)).resize(image.size, Image.Resampling.LANCZOS)))
        return out

    boxes = {}

    def locate(self, image, flat):
        return self.boxes[len(self.calls)]


class Geometry(unittest.TestCase):
    def test_crop_keeps_the_pixels_in_place(self):
        im = blank()
        ImageDraw.Draw(im).rectangle([50, 80, 99, 119], fill=(200, 30, 30, 255))
        small = Layer(im, (10, 20, 100, 100)).cropped()
        self.assertEqual(small.image.size, (54, 44))
        before = alpha(Layer(im, (10, 20, 100, 100)).on_canvas((200, 200))) > 128
        after = alpha(small.on_canvas((200, 200))) > 128
        self.assertLess((before ^ after).sum(), 6)

    def test_resizing_leaves_no_dark_fringe(self):
        im = blank()
        ImageDraw.Draw(im).ellipse([40, 40, 160, 160], fill=(250, 240, 230, 255))
        a = np.asarray(Layer(im, (3.4, 5.7, 91, 91)).on_canvas((120, 120)))
        edge = a[(a[..., 3] > 30) & (a[..., 3] < 220)]
        self.assertGreater(len(edge), 20)
        self.assertGreater(edge[:, :3].min(), 215)

    def test_shrinking_keeps_the_edge_colour(self):
        im = blank((800, 800))
        ImageDraw.Draw(im).ellipse([100, 100, 700, 700], fill=(120, 60, 50, 255))
        a = np.asarray(Layer(im, (2.3, 4.6, 160, 160)).on_canvas((170, 170)))
        edge = a[(a[..., 3] > 20) & (a[..., 3] < 235)][:, :3].astype(int)
        self.assertGreater(len(edge), 100)
        self.assertLess(np.abs(edge - (120, 60, 50)).max(), 14)

    def test_joined_hands_come_forward_without_the_shoulders(self):
        im = blank((400, 400))
        pen = ImageDraw.Draw(im)
        pen.rectangle([60, 40, 140, 300], fill=(200, 0, 0, 255))   # 上腕
        pen.rectangle([260, 40, 340, 300], fill=(200, 0, 0, 255))
        pen.rectangle([60, 260, 340, 300], fill=(0, 200, 0, 255))  # 前腕と手
        arms = Layer(im, (0, 0, 400, 400))
        self.assertTrue(arms_meet(arms, 200))
        rear, front = lift_hands(arms, 200, 80)
        self.assertGreater(front.alpha()[280, 200], 250)
        self.assertLess(front.alpha()[60:240].max(), 10)
        self.assertEqual(rear.alpha()[100, 100], 255)

    def test_sides_are_the_characters_own(self):
        im = blank()
        pen = ImageDraw.Draw(im)
        pen.rectangle([20, 90, 60, 110], fill=(255, 0, 0, 255))
        pen.rectangle([140, 90, 180, 110], fill=(0, 0, 255, 255))
        right, left = split_sides(Layer(im, (0, 0, 200, 200)), 100)
        self.assertEqual(np.nonzero(right.alpha())[1].max(), 60)
        self.assertEqual(np.nonzero(left.alpha())[1].min(), 140)

    def test_one_sided_layer_stays_whole(self):
        im = blank()
        ImageDraw.Draw(im).rectangle([120, 90, 180, 110], fill=(255, 0, 0, 255))
        right, left = split_sides(Layer(im, (0, 0, 200, 200)), 100)
        self.assertTrue(right.is_empty())
        self.assertEqual((left.alpha() > 0).sum(), (alpha(im) > 0).sum())

    def test_nose_and_mouth(self):
        nose, mouth = split_rows(Layer(drawn("nose_mouth"), (0, 0, *SIZE)))
        self.assertLess(np.nonzero(nose.alpha())[0].max(), 445)
        self.assertGreater(np.nonzero(mouth.alpha())[0].min(), 455)

    def test_merge_uses_the_denser_input(self):
        a = Layer(Image.new("RGBA", (100, 100), (255, 0, 0, 255)), (0, 0, 100, 100))
        b = Layer(Image.new("RGBA", (200, 200), (0, 0, 255, 255)), (50, 50, 50, 50))
        m = merge([a, b])
        self.assertEqual(m.box, (0, 0, 100, 100))
        self.assertEqual(m.image.width, 400)
        self.assertEqual(m.image.getpixel((300, 300))[:3], (0, 0, 255))


class Repair(unittest.TestCase):
    def test_face_shaped_hole_is_closed_with_dark_hair(self):
        back = np.asarray(drawn("back_hair")).copy()
        face = drawn("face")
        back[alpha(face) > 60] = 0
        fixed, count = fill_behind_face(Layer(Image.fromarray(back), (0, 0, *SIZE)), Layer(face, (0, 0, *SIZE)), SIZE)
        self.assertGreater(count, 40000)
        out = np.asarray(fixed.image)
        patch = out[330:400, 400:500]
        self.assertTrue((patch[..., 3] > 250).all())
        self.assertLess(patch[..., 0].mean(), mannequin.SHADE[0])
        self.assertGreater(patch[..., 2].mean(), patch[..., 0].mean() + 25)
        # もともとあった髪は変わらない。
        kept = back[..., 3] == 255
        self.assertLess(np.abs(out[kept].astype(int) - back[kept].astype(int)).max(), 2)

    def test_short_hair_does_not_grow(self):
        back = np.asarray(drawn("back_hair")).copy()
        back[300:] = 0
        fixed, _ = fill_behind_face(Layer(Image.fromarray(back), (0, 0, *SIZE)), Layer(drawn("face"), (0, 0, *SIZE)), SIZE)
        self.assertLess(np.nonzero(fixed.alpha() > 30)[0].max(), 306)

    def test_unknown_names_are_refused(self):
        with self.assertRaisesRegex(ValueError, "wings"):
            to_parts({"wings": Layer(drawn("face"), (0, 0, *SIZE))}, SIZE)


class Alignment(unittest.TestCase):
    def test_zoomed_layer_is_put_back(self):
        flat = Image.open(FIGURE / "flat.jpg").convert("RGB")
        body = Image.new("RGBA", SIZE, (0, 0, 0, 0))
        for n in ("body", "collar", "skirt"):
            body.alpha_composite(drawn(n))
        wrong = body.resize((1170, 1560), Image.Resampling.LANCZOS).crop((160, 420, 1060, 1620))
        (_, fixed), report = align_all([Image.new("RGBA", SIZE, (232, 234, 240, 255)), wrong], flat, False)
        self.assertEqual(report[1]["result"], "moved")
        self.assertAlmostEqual(report[1]["scale"], 1 / 1.3, delta=0.01)
        want, got = alpha(body)[330:1100] > 128, alpha(fixed)[330:1100] > 128
        self.assertGreater((want & got).sum() / (want | got).sum(), 0.95)

    def test_correct_layer_is_left_alone(self):
        flat = Image.open(FIGURE / "flat.jpg").convert("RGB")
        (_, same), report = align_all([Image.new("RGBA", SIZE, (0, 0, 0, 255)), drawn("body")], flat, False)
        self.assertEqual(report[1]["result"], "in place")
        self.assertTrue((np.asarray(same) == np.asarray(drawn("body"))).all())


class Pipeline(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.out = Path(self.tmp.name)

    def splitter(self, model):
        s = Splitter(FIGURE / "flat.jpg", self.out, model, log=lambda *_: None)
        original = s.run_pass

        def spy(name, image, box, context_is_picture):
            model.boxes[{"figure": 1, "head": 2, "eyes": 3}[name]] = tuple(int(v) for v in box)
            return original(name, image, box, context_is_picture)

        s.run_pass = spy
        return s

    def test_three_calls_rebuild_the_character(self):
        model = PerfectModel()
        raw = self.splitter(model).run()
        self.assertEqual(model.calls, ["figure", "head", "eyes"])
        parts = to_parts(raw, SIZE, log=lambda *_: None)
        for name in ("iris_L", "iris_R", "brow_L", "nose", "mouth_line", "mouth_inside", "hair_side_L", "back_hair", "arm_R"):
            self.assertIn(name, parts)
        want = np.nonzero(alpha(drawn("iris"))[:, 450:] > 128)
        x, y, w, h = parts["iris_L"].cropped(threshold=128, pad=0).box
        self.assertAlmostEqual(x, 450 + want[1].min(), delta=2)
        self.assertAlmostEqual(y, want[0].min(), delta=2)
        self.assertGreater(parts["iris_L"].image.width / parts["iris_L"].box[2], 2)  # 目は細部を多めに保つ
        lock = parts["hair_side_L"].box
        self.assertGreater(lock[1] + lock[3], 700)  # 頭の切り抜きより下まで続く

    def test_second_run_costs_nothing(self):
        self.splitter(PerfectModel()).run()
        again = PerfectModel()
        self.splitter(again).run()
        self.assertEqual(again.calls, [])

    def test_unnamed_layers_wait_for_names(self):
        model = PerfectModel()
        model.follows_order = False
        with self.assertRaises(NeedsNames) as stop:
            self.splitter(model).run()
        folder = stop.exception.folder
        self.assertTrue((folder / "contact.jpg").is_file())
        names = [s.name for s in PASSES["figure"]]
        (folder / "names.json").write_text(json.dumps({str(i): n for i, n in enumerate(names)}))
        with self.assertRaises(NeedsNames) as stop:
            self.splitter(model).run()
        self.assertEqual(stop.exception.folder.parent.name, "head")
        self.assertEqual(model.calls, ["figure", "head"])

    def test_folder_import_writes_a_valid_rig(self):
        with mock.patch("builtins.print"):
            self.assertEqual(main(["import-folder", str(FIGURE), "-o", str(self.out)]), 0)
        rig = json.loads((self.out / "rig.json").read_text())
        ids = {p["id"] for p in rig["parts"]}
        for p in rig["parts"]:
            self.assertTrue((self.out / p["file"]).is_file())
            self.assertIn(p.get("clip", p["id"]), ids)
            self.assertTrue("chain" not in p or p["chain"] in rig["physics"])
        self.assertAlmostEqual(rig["anchors"]["chin"][1], 511, delta=4)
        self.assertTrue(530 < rig["anchors"]["neck"][1] < 600)
        self.assertGreater(rig["anchors"]["eyes"]["L"]["center"][0], 450)


class Expressions(unittest.TestCase):
    def setUp(self):
        self.parts = {"face": Layer(Image.new("RGBA", (200, 200), (250, 230, 220, 255)), (100, 100, 200, 200))}
        ImageDraw.Draw(self.parts["face"].image).line([(10, 40), (10, 190)], fill=(60, 20, 20, 255), width=2)
        for side, x in (("R", 130), ("L", 230)):
            self.parts[f"eye_white_{side}"] = Layer(Image.new("RGBA", (40, 30), "white"), (x, 170, 40, 30))
            self.parts[f"lash_upper_{side}"] = Layer(Image.new("RGBA", (40, 8), (50, 20, 30, 255)), (x, 166, 40, 8))

    def test_painted_without_a_model(self):
        expressions.add(self.parts, log=lambda *_: None)
        for kind in ("shut", "smile"):
            for side, x in (("R", 130), ("L", 230)):
                a, _, w, _ = self.parts[f"lash_{kind}_{side}"].box
                self.assertAlmostEqual(a + w / 2, x + 20, delta=8)

    def test_only_the_eye_strokes_are_taken_and_paid_for_once(self):
        calls = []

        def editor(picture, prompt):
            calls.append(prompt)
            out = expressions.close_up({"face": self.parts["face"]}, ())
            k = expressions.SIZE / 224
            pen = ImageDraw.Draw(out)
            at = lambda x, y: ((x - 88) * k, (y - 88) * k)
            for x in (130, 230):
                pen.line([at(x, 185), at(x + 40, 185)], fill=(40, 10, 10), width=20)
            pen.line([at(130, 185), at(109, 185)], fill=(40, 10, 10), width=6)  # まつ毛が輪郭に触れている
            pen.line([at(111, 140), at(111, 290)], fill=(60, 20, 20), width=16)  # 輪郭はずれて返ってくる
            pen.line([at(170, 280), at(230, 280)], fill=(60, 20, 20), width=16)  # 余分な口
            return out

        with tempfile.TemporaryDirectory() as tmp:
            for _ in range(2):
                parts = dict(self.parts)
                expressions.add(parts, Path(tmp), editor, log=lambda *_: None)
        self.assertEqual(len(calls), 2)
        for kind in ("shut", "smile"):
            for side in "RL":
                self.assertLess(parts[f"lash_{kind}_{side}"].box[3], 12)

    def test_open_mouth_is_solid_and_leaves_the_jaw_out(self):
        bare = Image.new("RGB", (400, 400), (250, 230, 220))
        drawn = bare.copy()
        pen = ImageDraw.Draw(drawn)
        pen.ellipse([150, 180, 250, 240], fill=(255, 255, 255), outline=(90, 20, 20), width=5)  # すべて歯
        pen.line([(60, 330), (340, 330)], fill=(60, 20, 20), width=5)
        a = alpha(expressions.mouth_shape(drawn, bare, (100, 150, 300, 300)))
        self.assertEqual(a[210, 200], 255)
        self.assertEqual(a[330, 200], 0)

    def test_missing_key_stops_before_any_work(self):
        with mock.patch.dict(os.environ, {}, clear=True), self.assertRaises((ProviderError, SystemExit)), \
                mock.patch("ugokie.cli.finish") as finish, mock.patch("builtins.print"):
            code = main(["import-folder", str(FIGURE), "-o", "unused", "--expressions"])
            if code:
                raise SystemExit(code)
        finish.assert_not_called()


class ArmPoses(unittest.TestCase):
    size = (400, 600)

    def layer(self, *shapes):
        im = blank(self.size)
        pen = ImageDraw.Draw(im)
        for box, colour in shapes:
            pen.rectangle(box, fill=colour)
        return Layer(im, (0, 0, *self.size))

    def test_a_ribbon_handed_over_with_the_sleeve_is_removed(self):
        ribbon = [((60 + i * 6, 300, 62 + i * 6, 520), (200, 30, 30, 255) if i % 2 else (230, 190, 80, 255)) for i in range(12)]
        ribbon = [((x0, y0, x1 + 3, y1), c) for (x0, y0, x1, y1), c in ribbon]
        sleeve = ((40, 100, 200, 296), (250, 250, 250, 255))
        out = alpha(without(self.layer(sleeve, *ribbon), [self.layer(*ribbon)], self.size).image)
        self.assertGreater(out[200, 120], 250)
        self.assertEqual(out[450, 90], 0)

    def test_white_cloth_over_white_cloth_is_kept(self):
        sleeve = self.layer(((40, 100, 200, 400), (250, 250, 250, 255)))
        dress = self.layer(((20, 50, 300, 500), (252, 251, 250, 255)))
        self.assertIs(without(sleeve, [dress], self.size), sleeve)

    def test_the_arm_is_trimmed_to_what_the_drawing_shows(self):
        arm = self.layer(((100, 100, 160, 400), (250, 210, 190, 255)))
        drawing = Image.new("RGB", self.size, "white")
        pen = ImageDraw.Draw(drawing)
        pen.rectangle((100, 100, 160, 400), fill=(250, 210, 190))
        pen.rectangle((90, 90, 170, 200), fill=(120, 40, 40))  # 手前の袖口
        out = alpha(as_drawn(arm, drawing, self.size).image)
        self.assertEqual(out[150, 130], 0)
        self.assertGreater(out[300, 130], 250)

    def test_poses_reach_the_rig_and_the_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, rig_dir, web = Path(tmp) / "in", Path(tmp) / "rig", Path(tmp) / "web"
            source.mkdir()
            for path in FIGURE.glob("*.png"):
                (source / path.name).write_bytes(path.read_bytes())
            pose = blank(SIZE)
            pen = ImageDraw.Draw(pose)
            pen.rectangle((250, 600, 300, 900), fill="white")
            pen.rectangle((600, 600, 650, 900), fill="white")
            for name in ("idle", "wave"):
                pose.save(source / f"sleeves@{name}.png")
            arm = blank(SIZE)
            ImageDraw.Draw(arm).rectangle((240, 500, 270, 700), fill=(250, 210, 190, 255))
            arm.save(source / "forearm_R@wave.png")
            with mock.patch("builtins.print"):
                self.assertEqual(main(["import-folder", str(source), "-o", str(rig_dir), "--name", "a<b"]), 0)
                self.assertEqual(main(["export", str(rig_dir / "rig.json"), "-o", str(web)]), 0)
                self.assertEqual(main(["export", str(rig_dir / "rig.json"), "-o", str(web / "one.html"), "--single"]), 0)
            rig = json.loads((rig_dir / "rig.json").read_text())
            parts = {p["id"]: p for p in rig["parts"]}
            self.assertEqual(rig["poses"], ["idle", "wave"])
            self.assertEqual(parts["sleeve_R@idle"]["pose"], ["idle"])
            self.assertEqual(parts["sleeve_R@idle"]["chain"], parts["sleeve_R@wave"]["chain"])
            self.assertFalse(any(k.startswith("arm") for k in parts))
            fore = parts["forearm_R@wave"]
            self.assertGreater(fore["pivot"][1], fore["tip"][1])
            for p in rig["parts"]:
                self.assertTrue((web / p["file"]).is_file())
            self.assertTrue((web / "ugokie.js").is_file())
            page = (web / "one.html").read_text()
            self.assertIn("data:image/webp;base64,", page)
            self.assertNotIn("a<b", page)

    def test_pose_arguments_are_checked_before_any_call(self):
        flat = str(FIGURE / "flat.jpg")
        for extra in (["--pose", "idle"], ["--pose", "idle=/nowhere.png"], ["--raised", "wave=R"],
                      ["--pose", f"wave={flat}", "--raised", "wave=left"]):
            with mock.patch("sys.stderr"), mock.patch.object(Splitter, "run") as run:
                self.assertEqual(main(["split", flat, "-o", "/tmp/unused", *extra]), 1)
                run.assert_not_called()


class Services(unittest.TestCase):
    slots = PASSES["figure"]
    picture = Image.new("RGB", (100, 200), "white")

    def test_missing_key_is_named_before_any_request(self):
        with mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(providers, "_request") as net:
            for p in providers.PROVIDERS.values():
                with self.assertRaisesRegex(ProviderError, p.env):
                    p.split(self.picture, self.slots)
            net.assert_not_called()

    def test_atlas_nb3_request(self):
        sent = []

        def reply(url, headers, body=None, **_):
            sent.append((url, body))
            return {"data": {"id": "j1"}} if body else {"data": {"status": "completed", "outputs": ["https://x/1.png"] * 6}}

        with mock.patch.dict(os.environ, {"ATLASCLOUD_API_KEY": "k"}), mock.patch.object(providers, "call_json", reply), \
                mock.patch.object(providers, "fetch_image", lambda u: blank()), mock.patch("time.sleep"):
            out = providers.PROVIDERS["atlas-nb3"].split(self.picture, self.slots)
        self.assertEqual(len(out), 6)
        self.assertEqual(len(sent[0][1]["layers"]), 6)
        self.assertTrue(sent[1][0].endswith("/prediction/j1"))

    def test_seedream_boxes_follow_the_base_image(self):
        done = {"data": {"status": "completed", "outputs": ["b", "l"], "layers": [
            {"z_index": 0}, {"z_index": 1, "name": "hair", "bounding_box": {"absolute": [50, 40, 150, 240]}}]}}
        images = {"b": blank((200, 400)), "l": blank((100, 200))}
        with mock.patch.dict(os.environ, {"ATLASCLOUD_API_KEY": "k"}), mock.patch("time.sleep"), \
                mock.patch.object(providers, "call_json", lambda u, h, body=None, **_: {"data": {"id": "j"}} if body else done), \
                mock.patch.object(providers, "fetch_image", images.get):
            out = providers.PROVIDERS["atlas-seedream"].split(self.picture, self.slots)
        self.assertEqual(out[1].box, (0.25, 0.1, 0.5, 0.5))
        self.assertEqual(out[1].name, "hair")

    def test_fal_key_only_goes_to_fal(self):
        with mock.patch.dict(os.environ, {"FAL_KEY": "k"}), mock.patch.object(
                providers, "call_json", return_value={"status_url": "https://evil.example/s", "response_url": "https://evil.example/r"}) as net:
            with self.assertRaisesRegex(ProviderError, "Unexpected address"):
                providers.PROVIDERS["fal-qwen"].split(self.picture, self.slots)
            self.assertEqual(net.call_count, 1)

    def test_a_failed_submit_is_not_repeated(self):
        import urllib.error
        with mock.patch.object(providers, "_request", side_effect=urllib.error.URLError("down")) as net:
            with self.assertRaises(ProviderError):
                providers.call_json("https://x", {}, {"a": 1})
            self.assertEqual(net.call_count, 1)


if __name__ == "__main__":
    unittest.main()
