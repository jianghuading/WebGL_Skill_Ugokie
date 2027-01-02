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
from ugokie import expressions, mend, order, providers  # noqa: E402
from ugokie.align import align_all  # noqa: E402
from ugokie.cli import main  # noqa: E402
from ugokie.layers import Layer, load_rgba, merge, split_rows, split_sides  # noqa: E402
from ugokie.parts import arms_meet, as_drawn, fill_behind_face, lift_hands, to_parts, without  # noqa: E402
from ugokie.providers import ProviderError, RawLayer  # noqa: E402
from ugokie.rig import write_rig  # noqa: E402
from ugokie.split import PASSES, NeedsNames, Splitter, two_sets  # noqa: E402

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

    def test_layers_in_the_wrong_order_are_recognised(self):
        class Shuffled(PerfectModel):
            mixes_order = True

            def split(self, image, slots):
                out = super().split(image, slots)
                base = RawLayer(Image.new("RGBA", image.size, (240, 214, 190, 255)))
                return [out[i] for i in (1, 5, 4, 3, 2)] + [base]  # 実際に返ってきた並び

        splitter = self.splitter(Shuffled())
        with mock.patch("ugokie.matte.remove_background") as cut:
            splitter.run()
        cut.assert_not_called()  # 下地は不透明で当たり前なので、切り抜きに出さない
        for name, slots in PASSES.items():
            if name in splitter.report["passes"]:
                names = [s.name for s in slots]
                got = splitter.report["passes"][name]["layers"]
                self.assertEqual([n for n in got if n != "headwear"], [n for n in (names[i] for i in (0, 1, 5, 4, 3, 2)) if n != "headwear"])

    def test_folder_import_writes_a_valid_rig(self):
        with mock.patch("builtins.print"):
            self.assertEqual(main(["import-folder", str(FIGURE), "-o", str(self.out)]), 0)
        rig = json.loads((self.out / "rig.json").read_text(encoding="utf-8"))
        ids = {p["id"] for p in rig["parts"]}
        for p in rig["parts"]:
            self.assertTrue((self.out / p["file"]).is_file())
            self.assertIn(p.get("clip", p["id"]), ids)
            self.assertTrue("chain" not in p or p["chain"] in rig["physics"])
        self.assertAlmostEqual(rig["anchors"]["chin"][1], 511, delta=4)
        self.assertTrue(530 < rig["anchors"]["neck"][1] < 600)
        self.assertGreater(rig["anchors"]["eyes"]["L"]["center"][0], 450)


class TwoSets(unittest.TestCase):
    """全身を奥と手前の 2 回に分けて頼むモデル。"""

    class Model(providers.Provider):
        id = "two-sets"
        follows_order = True
        two_sets = True
        broken = ""
        twice = False

        def __init__(self):
            self.calls = []

        def split(self, image, slots):
            names = [s.name for s in slots]
            which = "under" if "back_hair" in names else "over"
            self.calls.append(which)
            if which == self.broken:
                raise ProviderError("down")
            stack = {"back_hair": ["back_hair"], "body": ["body", "skirt", "collar"], "arms": ["arms"],
                     "head": ["face", "eye_white", "iris", "lash_upper", "nose_mouth", "hair_side", "hair_front", "ahoge"]}
            out = []
            for name in names:
                full = Image.new("RGBA", SIZE, (0, 0, 0, 0))
                for item in stack.get(name, []):
                    full.alpha_composite(drawn(item))
                out.append(RawLayer(full))
            return out + out[-1:] if self.twice and which == "under" else out

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def figure(self, model):
        s = Splitter(FIGURE / "flat.jpg", self.tmp.name, model, log=lambda *_: None)
        return s.run_figure(), s

    def test_both_sets_have_a_layer_for_what_is_left(self):
        sets = two_sets(PASSES["figure"])
        self.assertEqual([s.name for s in sets["under"]], ["background", "back_hair", "body", "rest"])
        self.assertEqual([s.name for s in sets["over"]], ["rest", "arms", "head", "headwear"])

    def test_figure_is_joined_from_two_calls_and_cached(self):
        model = self.Model()
        figure, _ = self.figure(model)
        self.assertEqual(sorted(model.calls), ["over", "under"])
        self.assertNotIn("rest", figure)
        self.assertLessEqual({"back_hair", "body", "arms", "head"}, set(figure))
        again = self.Model()
        self.figure(again)
        self.assertEqual(again.calls, [])

    def test_a_layer_returned_twice_is_counted_once(self):
        model = self.Model()
        model.twice = True
        figure, splitter = self.figure(model)
        self.assertEqual(splitter.report["passes"]["figure-under"]["layers"], ["background", "back_hair", "body", "rest", None])
        self.assertIn("body", figure)

    def test_mending_does_not_move_the_paid_crop(self):
        with mock.patch.object(mend, "mend", lambda figure, *_: ({**figure, "head": figure["body"]}, {})):
            _, changed = self.figure(self.Model())
        _, plain = self.figure(self.Model())
        self.assertEqual(changed.head_box, plain.head_box)

    def test_the_finished_half_is_not_paid_for_twice(self):
        model = self.Model()
        model.broken = "over"
        with self.assertRaises(ProviderError):
            self.figure(model)
        again = self.Model()
        self.figure(again)
        self.assertEqual(again.calls, ["over"])


class Mend(unittest.TestCase):
    def setUp(self):
        stack = {"back_hair": ["back_hair"], "body": ["body", "skirt", "collar"], "arms": ["arms"],
                 "head": ["face", "eye_white", "iris", "lash_upper", "nose_mouth", "brows", "hair_side", "hair_front", "ahoge"]}
        self.layers, flat = {}, Image.new("RGBA", SIZE, (150, 160, 175, 255))
        for name in mend.ORDER:
            full = blank(SIZE)
            for item in stack.get(name, []):
                full.alpha_composite(drawn(item))
            self.layers[name] = full
            flat.alpha_composite(full)
        self.source = flat.convert("RGB")
        self.solid = mend.figure_mask(self.source)

    def run_mend(self):
        return mend.mend({k: Layer(v, (0, 0, *SIZE)) for k, v in self.layers.items()}, self.source, self.solid)

    def test_faithful_layers_stay_as_they_are(self):
        out, report = self.run_mend()
        self.assertLess(report["wrong after %"], 0.5)
        self.assertEqual(report["pieces put back"], 0)
        body = np.asarray(out["body"].image).astype(int) - np.asarray(self.layers["body"]).astype(int)
        self.assertLess(np.abs(body[200:-20][alpha(self.layers["body"])[200:-20] > 250]).mean(), 3)

    def test_invented_hair_is_removed(self):
        ImageDraw.Draw(self.layers["back_hair"]).rectangle((720, 300, 800, 700), fill=(96, 78, 150, 255))
        out, _ = self.run_mend()
        self.assertLess(alpha(out["back_hair"].image)[320:680, 740:780].max(), 10)
        self.assertGreater(alpha(out["back_hair"].image)[400, 230], 240)

    def test_lost_cloth_returns_to_the_layer_it_touches(self):
        data = np.asarray(self.layers["arms"]).copy()
        data[950:, :450] = 0
        self.layers["arms"] = Image.fromarray(data)
        out, report = self.run_mend()
        self.assertGreaterEqual(report["pieces put back"], 1)
        self.assertGreater(alpha(out["arms"].image)[975, 237], 240)

    def test_a_neck_drawn_over_the_collar_is_opened(self):
        ImageDraw.Draw(self.layers["head"]).rectangle((400, 480, 500, 700), fill=(240, 214, 190, 255))
        out, _ = self.run_mend()
        self.assertLess(alpha(out["head"].image)[660, 450], 20)

    def test_a_layer_in_the_wrong_tone_is_corrected(self):
        data = np.asarray(self.layers["arms"]).copy()
        data[..., :3] = np.clip(data[..., :3].astype(int) + 50, 0, 255)
        self.layers["arms"] = Image.fromarray(data)
        out, report = self.run_mend()
        self.assertGreater(report["wrong before %"], 5)
        self.assertLess(report["wrong after %"], 1)

    def test_a_missing_pattern_is_taken_from_the_drawing(self):
        pen = ImageDraw.Draw(self.source)
        pen.rectangle((215, 760, 260, 800), fill=(200, 40, 40))
        out, _ = self.run_mend()
        got = np.asarray(out["arms"].image)
        self.assertLess(np.abs(got[780, 237, :3].astype(int) - (200, 40, 40)).max(), 12)
        self.assertLess(np.abs(got[700, 237].astype(int) - np.asarray(self.layers["arms"])[700, 237]).max(), 14)

    def test_the_tip_of_a_lock_goes_to_the_hair_and_not_to_the_dress(self):
        data = np.asarray(self.layers["head"]).copy()
        data[690:, :] = 0  # 毛先だけ描かれなかった
        body = np.asarray(self.layers["body"]).copy()
        body[600:800, 250:330] = (150, 156, 168, 255)
        self.layers["head"], self.layers["body"] = Image.fromarray(data), Image.fromarray(body)
        flat = np.asarray(self.source).copy()
        flat[690:712, 268:302] = (96, 78, 150)
        self.source = Image.fromarray(flat)
        out, _ = self.run_mend()
        self.assertGreater(alpha(out["head"].image)[702, 285], 200)
        self.assertLess(np.abs(np.asarray(out["body"].image)[702, 285, :3].astype(int) - (150, 156, 168)).max(), 20)

    def test_a_different_pattern_inside_a_layer_is_never_a_hole(self):
        # 袖の中の柄が、たまたま背景と同じ色
        ImageDraw.Draw(self.source).rectangle((222, 760, 252, 800), fill=(150, 160, 175))
        ImageDraw.Draw(self.layers["arms"]).rectangle((222, 760, 252, 800), fill=(20, 20, 60, 255))
        out, _ = self.run_mend()
        self.assertGreater(alpha(out["arms"].image)[780, 237], 250)

    def test_background_inside_a_ring_is_not_a_lost_piece(self):
        pen = ImageDraw.Draw(self.source)
        pen.ellipse((350, 4, 550, 50), outline=(230, 200, 90), width=5)
        ImageDraw.Draw(self.layers["headwear"]).ellipse((350, 4, 550, 50), outline=(230, 200, 90, 255), width=5)
        self.solid = mend.figure_mask(self.source)
        _, report = self.run_mend()
        self.assertEqual(report["pieces put back"], 0)

    def test_a_painted_background_is_left_alone(self):
        rng = np.random.default_rng(1)
        busy = Image.fromarray(rng.integers(0, 255, (60, 40, 3), np.uint8)).resize(SIZE)
        self.assertIsNone(mend.figure_mask(busy))
        self.solid = None
        out, report = self.run_mend()
        self.assertIs(out["body"].image, self.layers["body"])
        self.assertIn("skipped", report["result"])

    def test_transparency_is_the_mask_when_there_is_any(self):
        picture = blank()
        ImageDraw.Draw(picture).rectangle((50, 50, 150, 150), fill=(255, 255, 255, 255))
        mask = mend.figure_mask(picture)
        self.assertEqual((mask[100, 100], mask[10, 10]), (1, 0))


class Order(unittest.TestCase):
    def test_the_given_order_is_kept_when_nothing_speaks_against_it(self):
        same = Image.new("RGBA", (200, 200), (90, 90, 90, 255))
        self.assertEqual(order.identify([same] * 4, ["a", "b", "c", "d"], same), ["a", "b", "c", "d"])

    def test_a_full_layer_moves_to_the_bottom(self):
        self.assertEqual(order.base_first("abcd", [False, False, True, False]), [2, 0, 1, 3])
        self.assertEqual(order.base_first("abc", [False] * 3), [0, 1, 2])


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
            rig = json.loads((rig_dir / "rig.json").read_text(encoding="utf-8"))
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
            page = (web / "one.html").read_text(encoding="utf-8")
            self.assertIn("data:image/webp;base64,", page)
            self.assertNotIn("a<b", page)

    def test_pose_arguments_are_checked_before_any_call(self):
        flat = str(FIGURE / "flat.jpg")
        for extra in (["--pose", "idle"], ["--pose", "idle=/nowhere.png"], ["--raised", "wave=R"],
                      ["--pose", f"wave={flat}", "--raised", "wave=left"]):
            with mock.patch("sys.stderr"), mock.patch.object(Splitter, "run") as run:
                self.assertEqual(main(["split", flat, "-o", "/tmp/unused", *extra]), 1)
                run.assert_not_called()


class Cloth(unittest.TestCase):
    """手を前で合わせ、長い袖とスカートを着た図形の人形。"""
    size = (600, 1000)
    SKIN, WHITE, RED = (240, 214, 190, 255), (238, 238, 244, 255), (190, 40, 40, 255)

    def layer(self, *shapes):
        image = Image.new("RGBA", self.size, (0, 0, 0, 0))
        pen = ImageDraw.Draw(image)
        for points, colour in shapes:
            (pen.rectangle if len(points) == 4 and not isinstance(points[0], tuple) else pen.polygon)(points, fill=colour)
        return Layer(image, (0, 0, *self.size))

    def raw(self, **changes):
        """頭の幅 120、手の下端 430、袖の下端 700、腰 440。"""
        sleeve = lambda f: [(f(210), 300), (f(250), 300), (f(250), 440), (f(180), 700), (f(80), 700)]
        parts = {
            "face": self.layer(((240, 80, 360, 230), self.SKIN)),
            "body": self.layer(((240, 250, 360, 460), self.WHITE), ([(240, 440), (360, 440), (460, 640), (140, 640)], self.WHITE)),
            "arms": self.layer((sleeve(lambda x: x), self.WHITE), (sleeve(lambda x: 600 - x), self.WHITE),
                               ((240, 390, 360, 430), self.SKIN)),
        }
        parts.update(changes)
        return {k: v for k, v in parts.items() if v is not None}

    def with_skirt(self, **changes):
        return self.raw(**{
            "legs": self.layer(((255, 500, 295, 960), self.SKIN), ((305, 500, 345, 960), self.SKIN)),
            "skirt_back": self.layer(([(240, 440), (360, 440), (480, 860), (120, 860)], (170, 170, 180, 255))),
            "ribbons": self.layer(([(230, 440), (250, 440), (150, 800), (90, 800)], self.RED),
                                  ([(370, 440), (350, 440), (450, 800), (510, 800)], self.RED)), **changes})

    def build(self, raw, **options):
        parts = to_parts(raw, self.size, log=lambda *_: None, **options)
        with tempfile.TemporaryDirectory() as out:
            rig = write_rig(parts, self.size, Path(out), "doll")
        return parts, {p["id"]: p for p in rig["parts"]}, rig["physics"]

    def test_sleeves_sway_below_the_hands_only(self):
        _, rig, physics = self.build(self.raw())
        self.assertNotIn("arms_front", rig)
        self.assertNotIn("chain", rig["arms_held"])
        for side in "RL":
            self.assertEqual(rig[f"sleeve_{side}"]["role"], "cloth")
            self.assertAlmostEqual(rig[f"sleeve_{side}"]["pivot"][1], 431, delta=4)
            self.assertIn("ripple", physics[f"drape_{side}"])

    def test_stiff_arms_and_narrow_props_do_not_sway(self):
        _, rig, _ = self.build(self.raw(), stiff_arms=True)
        self.assertNotIn("sleeve_R", rig)
        staff = self.layer(((240, 390, 360, 430), self.SKIN), ((225, 200, 243, 900), (120, 80, 50, 255)))
        _, rig, _ = self.build(self.raw(arms=staff))
        self.assertNotIn("sleeve_R", rig)
        self.assertNotIn("chain", rig["arms_front"])

    def test_a_hand_that_hangs_lower_keeps_its_sleeve_still_above_it(self):
        arms = self.raw()["arms"].image
        ImageDraw.Draw(arms).rectangle((110, 600, 160, 660), fill=self.SKIN)
        _, rig, _ = self.build(self.raw(arms=Layer(arms, (0, 0, *self.size))))
        self.assertFalse([p for p in rig.values() if p.get("chain", "").startswith("drape") and p["pivot"][1] < 655])

    def test_the_front_of_a_wide_skirt_is_freed_at_the_waist(self):
        parts, rig, physics = self.build(self.with_skirt())
        self.assertAlmostEqual(rig["skirt_front"]["pivot"][1], 440, delta=4)
        self.assertEqual(rig["skirt_front"]["pivot"][1], rig["skirt_back"]["pivot"][1])
        self.assertIn("skirt_front", physics)
        self.assertLess(rig["body"]["rect"][1] + rig["body"]["rect"][3], 470)
        order = list(rig)
        self.assertLess(order.index("body"), order.index("skirt_front"))
        self.assertLess(order.index("skirt_front"), order.index("ribbon_R"))

    def test_shorts_stay_on_the_body(self):
        shorts = self.layer(((240, 250, 360, 460), self.WHITE), ((250, 440, 350, 640), self.WHITE))
        _, rig, _ = self.build(self.with_skirt(body=shorts))
        self.assertNotIn("skirt_front", rig)

    def test_the_skirt_goes_on_under_the_ribbon_and_stays_out_of_sight(self):
        raw = self.with_skirt()
        parts, _, _ = self.build(raw)
        before, after = (alpha(p.on_canvas(self.size)) > 128 for p in (raw["skirt_back"], parts["skirt_back"]))
        grown = after & ~before
        self.assertGreater(grown.sum(), 300)
        hidden = np.max([alpha(parts[k].on_canvas(self.size)) for k in ("ribbon_R", "ribbon_L", "sleeve_R", "sleeve_L")], axis=0)
        self.assertGreater((hidden[grown] > 200).mean(), 0.97)

    def test_sleeve_and_ribbon_share_one_motion(self):
        _, rig, _ = self.build(self.with_skirt())
        for key in ("chain", "reach"):
            self.assertEqual(rig["sleeve_R"][key], rig["ribbon_R"][key])
        self.assertEqual(rig["sleeve_R"]["pivot"][1], rig["ribbon_R"]["pivot"][1])

    def test_a_scrap_of_ribbon_is_taken_out_of_the_sleeve(self):
        def folded(phase, box, image):  # 線はなく、ひだの明暗だけがある布
            a = np.asarray(image).copy()
            x0, y0, x1, y1 = box
            for x in range(x0, x1):
                a[y0:y1, x] = (int(190 + 28 * np.sin(x / 7 + phase)), 40, 40, 255)
            return Layer(Image.fromarray(a), (0, 0, *self.size))
        raw = self.raw()
        box = (190, 720, 260, 800)
        body, arms = folded(0, box, raw["body"].image), folded(0, box, raw["arms"].image)
        parts, _, _ = self.build(self.raw(body=body, arms=arms))
        self.assertLess(alpha(parts["sleeve_R"].on_canvas(self.size))[730:790, 200:250].max(), 30)
        self.assertGreater(alpha(parts["sleeve_R"].on_canvas(self.size))[600, 180], 250)
        # 切れ端に沿って袖までつながる輪郭線も残さない
        line = arms.image.copy()
        ImageDraw.Draw(line).line((188, 690, 188, 802), fill=(60, 10, 10, 255), width=1)
        parts, _, _ = self.build(self.raw(body=body, arms=Layer(line, (0, 0, *self.size))))
        self.assertLess(alpha(parts["sleeve_R"].on_canvas(self.size))[735:790, 180:196].max(), 30)
        # 同じ色でも、ひだが違えば別の布
        parts, _, _ = self.build(self.raw(body=body, arms=folded(2.5, box, raw["arms"].image)))
        self.assertGreater(alpha(parts["sleeve_R"].on_canvas(self.size))[760, 225], 250)

    def test_an_arm_at_the_side_sways_only_when_the_hand_is_high(self):
        def arms(hand):
            both = lambda x0, x1: (((x0, 300, x1, 760), self.WHITE), ((600 - x1, 300, 600 - x0, 760), self.WHITE))
            hands = [((x, hand, x + 50, hand + 40), self.SKIN) for x in (100, 450)]
            return self.layer(*both(80, 200), *hands)
        _, rig, physics = self.build(self.raw(arms=arms(380)))
        self.assertEqual((rig["arm_R"]["chain"], rig["arm_R"]["role"]), ("drape_R", "arm"))
        self.assertLess(rig["arm_R"]["pivot"][1], 350)  # 肩は動かさない
        _, rig, _ = self.build(self.raw(arms=arms(700)))
        self.assertNotIn("chain", rig["arm_R"])


class Services(unittest.TestCase):
    slots = PASSES["figure"]
    picture = Image.new("RGB", (100, 200), "white")

    def test_missing_key_is_named_before_any_request(self):
        with mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(providers, "_request") as net:
            for p in providers.PROVIDERS.values():
                with self.assertRaisesRegex(ProviderError, p.env):
                    p.split(self.picture, self.slots)
            net.assert_not_called()

    def setUp(self):
        self.mode = {"group": "image", "model": "nano-banana-3", "refs": [{"field": "images"}],
                     "params": [{"name": "aspectRatio"}, {"name": "imageSize", "options": ["2K"]},
                                {"name": "transparent_layers"}]}
        self.catalog = {"series": [{"modes": [self.mode]}]}
        self.provider = providers.PROVIDERS["enjakuai-nb3"]
        for patch in (mock.patch.dict(os.environ, {self.provider.env: "test"}), mock.patch("time.sleep")):
            patch.start()
            self.addCleanup(patch.stop)

    def test_layer_request_and_registration(self):
        returned = blank((900, 1600))
        ImageDraw.Draw(returned).rectangle((248, 0, 648, 1599), fill=(255, 0, 0, 255))
        replies = [self.catalog, {"generation": {"id": "j1"}},
                   {"generation": {"status": "completed", "results": ["/a.png"] * 6}}]
        with mock.patch.object(providers, "_upload", return_value="img1"), \
                mock.patch.object(providers, "call_json", side_effect=replies) as call, \
                mock.patch.object(providers, "fetch_image", return_value=returned) as fetch:
            out = self.provider.split(Image.new("RGB", (100, 400), "white"), self.slots)
        catalog, submit, poll = call.call_args_list
        self.assertTrue(catalog.args[0].endswith("/models"))
        self.assertEqual(submit.args[0], providers.API + "/submit")
        self.assertEqual(submit.args[1]["X-Model-Key"], "test")
        body = submit.args[2]
        self.assertEqual(body["params"], {"aspectRatio": "9:16", "imageSize": "2K", "transparent_layers": True})
        self.assertEqual(body["refs"], {"images": ["img1"]})
        self.assertIn("exactly 6 separate", body["prompt"])
        self.assertIn("Layer 5: ", body["prompt"])
        self.assertTrue(poll.args[0].endswith("/record/j1"))
        fetch.assert_called_with(providers.BASE + "/a.png")
        self.assertEqual(len(out), 6)
        self.assertEqual(out[0].image.size, (400, 1600))
        self.assertEqual(alpha(out[0].image).min(), 255)

    def test_flat_picture_is_rejected(self):
        with mock.patch.object(self.provider, "run", return_value=["a.png"]):
            with self.assertRaisesRegex(ProviderError, "one flat picture"):
                self.provider.split(self.picture, self.slots)

    def test_missing_feature_stops_before_upload(self):
        self.mode["params"].pop()
        with mock.patch.object(providers, "call_json", return_value=self.catalog), \
                mock.patch.object(providers, "_upload") as upload, self.assertRaises(ProviderError):
            self.provider.split(self.picture, self.slots)
        upload.assert_not_called()

    def test_edits_and_cutouts(self):
        from ugokie import matte
        self.catalog["series"][0]["modes"].append({"group": "matting", "model": "cut", "refs": [{"field": "image"}]})
        done = {"generation": {"id": "j", "status": "completed", "results": ["https://cdn.example/a.png"]}}
        with mock.patch.object(providers, "_upload", return_value="art"), \
                mock.patch.object(providers, "call_json", side_effect=[self.catalog, done] * 2) as call, \
                mock.patch.object(providers, "fetch_image", return_value=blank()) as fetch:
            providers.PROVIDERS["enjakuai-isolate"].edit(self.picture, "eyes")
            self.assertEqual(matte.remove_background(self.picture).size, self.picture.size)
        self.assertFalse(call.call_args_list[1].args[2]["params"]["transparent_layers"])
        self.assertEqual(call.call_args_list[3].args[2]["refs"], {"image": ["art"]})
        fetch.assert_called_with("https://cdn.example/a.png")

    def test_failed_generation_is_not_repeated(self):
        replies = [self.catalog, {"generation": {"id": "j", "status": "failed"}}]
        with mock.patch.object(providers, "_upload", return_value="art"), \
                mock.patch.object(providers, "call_json", side_effect=replies) as call, self.assertRaises(ProviderError):
            self.provider.split(self.picture, self.slots)
        self.assertEqual(call.call_count, 2)

    def test_no_authenticated_redirects(self):
        from urllib.request import Request
        req = Request(providers.API + "/models", headers={"X-Model-Key": "test"})
        with self.assertRaises(ProviderError):
            providers._SafeRedirect().redirect_request(req, None, 302, "", {}, "https://other.example/")

    def test_a_failed_submit_is_not_repeated(self):
        import urllib.error
        with mock.patch.object(providers, "_request", side_effect=urllib.error.URLError("down")) as net:
            with self.assertRaises(ProviderError):
                providers.call_json("https://x", {}, {"a": 1})
            self.assertEqual(net.call_count, 1)


if __name__ == "__main__":
    unittest.main()
