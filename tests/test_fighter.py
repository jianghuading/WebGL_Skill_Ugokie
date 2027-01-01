"""格闘キャラクターの取り込みと焼き込みのテスト。   python -m unittest tests.test_fighter

Godot まで通すには、環境変数 GODOT に Godot のコンソール版の場所を入れる。"""
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tests import fighter  # noqa: E402
from ugokie import bake as baking  # noqa: E402
from ugokie.cli import main  # noqa: E402
from ugokie.fighter import LAYERS, carry, import_fighter  # noqa: E402
from ugokie.joints import Shape, limb  # noqa: E402
from ugokie.layers import Layer, load_rgba  # noqa: E402

_folder = tempfile.TemporaryDirectory()
ART = Path(_folder.name)
FIGURES = {"beast": (fighter.BEAST, ()), "claw": (fighter.BEAST, fighter.DRAW), "upright": (fighter.UPRIGHT, ())}
RIGS = {}


def quiet(*_):
    pass


def setUpModule():
    for name, (figure, without) in FIGURES.items():
        fighter.write(ART / name, figure, without)
        RIGS[name] = import_fighter(ART / name, ART / "out" / name, source=ART / name / "flat.png", log=quiet)


def tearDownModule():
    _folder.cleanup()


def command(*args):
    """CLI を呼び、(終了コード, 出力, エラー) を返す。"""
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = main([str(a) for a in args])
    return code, out.getvalue(), err.getvalue()


def parts(rig):
    return {p["id"]: p for p in rig["parts"]}


def copy(name, *without):
    """図の一部のレイヤーだけを写したフォルダー。"""
    folder = Path(tempfile.mkdtemp(dir=ART))
    for path in (ART / name).glob("*.png"):
        if path.stem not in without and path.stem != "flat":
            shutil.copyfile(path, folder / path.name)
    return folder


LIMBS = {"arm": (("upper", "shoulder"), ("lower", "elbow"), ("hand", "wrist"), "fingers"),
         "leg": (("thigh", "hip"), ("shin", "knee"), ("foot", "ankle"), "toe")}


class JointFinding(unittest.TestCase):
    def near(self, at, truth, share, size, label):
        error = float(np.hypot(*np.subtract(at, truth))) / max(size)
        self.assertLess(error, share, f"{label}: {[round(v) for v in at]}, drawn at {truth}")

    def test_limbs_follow_the_drawing(self):
        for name in ("beast", "upright"):
            rig, truth, size = RIGS[name], fighter.truth(FIGURES[name][0]), RIGS[name]["canvas"]
            bones = rig["skeleton"]["bones"]
            for names in LIMBS.values():
                for side in "NF":
                    *joints, end = names
                    for bone, key in joints:
                        # まっすぐな脚では、ひざと足首の位置は長さの割合でしか決まらない。
                        loose = name == "upright" and key in ("knee", "ankle")
                        self.near(bones[f"{bone}_{side}"]["at"], truth[f"{key}_{side}"], 0.035 if loose else 0.02, size, f"{name} {key}_{side}")
                    self.near(bones[f"{joints[-1][0]}_{side}"]["tip"], truth[f"{end}_{side}"], 0.02, size, f"{name} {end}_{side}")

    def test_body_and_tail(self):
        for name in ("beast", "upright"):
            rig, truth, size = RIGS[name], fighter.truth(FIGURES[name][0]), RIGS[name]["canvas"]
            bones, tail = rig["skeleton"]["bones"], parts(rig)["tail"]
            for key, at in (("hips", bones["hips"]["at"]), ("waist", bones["torso"]["at"]), ("neck", bones["head"]["at"]),
                            ("crown", bones["head"]["tip"]), ("tail_root", tail["pivot"]), ("tail_tip", tail["tip"])):
                self.near(at, truth[key], 0.025, size, f"{name} {key}")
            self.assertEqual(bones["hips"]["tip"], bones["torso"]["at"])
            self.assertEqual(bones["torso"]["tip"], bones["head"]["at"])
            self.assertAlmostEqual(rig["skeleton"]["ground"], truth["toe_N"][1], delta=0.015 * max(size))

    def test_weapons(self):
        truth, bones = fighter.truth(fighter.UPRIGHT), RIGS["upright"]["skeleton"]["bones"]
        for side in "NF":
            for end, key in (("at", "grip"), ("tip", "point")):
                self.near(bones[f"weapon_{side}"][end], truth[f"{key}_{side}"], 0.01, RIGS["upright"]["canvas"], f"{key}_{side}")

    def test_the_drawing_arm_is_measured_on_its_own_layer(self):
        truth, size = fighter.truth(fighter.BEAST), RIGS["beast"]["canvas"]
        own = parts(RIGS["beast"])
        rest = own["arm_N@draw"]["rest"]
        for bone, key in LIMBS["arm"][:3]:
            self.near(rest[f"{bone}_N"]["at"], truth[f"{key}_D"], 0.02, size, key)
        blade = own["weapon_N"]["rest"]
        self.assertEqual(set(blade), {"weapon_N", "hand_N"})
        self.near(blade["weapon_N"]["at"], truth["grip_D"], 0.01, size, "grip")
        self.near(blade["weapon_N"]["tip"], truth["point_D"], 0.01, size, "point")
        self.assertEqual(blade["hand_N"], rest["hand_N"])
        # 今の手に対する刃の位置は、別の絵の手に対する位置と同じ。拳が短くても手と刃は拡大されない。
        bones = RIGS["beast"]["skeleton"]["bones"]
        length = lambda b: np.hypot(*np.subtract(b["tip"], b["at"]))
        self.assertAlmostEqual(length(rest["hand_N"]) / length(bones["hand_N"]), 1, delta=0.01)
        for end in ("at", "tip"):
            moved = carry(blade["weapon_N"][end], *blade["hand_N"].values(), bones["hand_N"]["at"], bones["hand_N"]["tip"])
            self.assertLess(np.hypot(*(moved - bones["weapon_N"][end])), 0.1)

    def test_sharply_bent_arms(self):
        """構えによっては、前腕が上腕の近くまで折り返す。"""
        turn = lambda a: np.array([np.sin(np.radians(a)), np.cos(np.radians(a))])
        for first, bend, wrist in ((-60, 110, 10), (20, 125, -20), (80, -90, 30), (0, 0, 0)):
            at = [np.array([1100.0, 800.0])]
            for angle, size in ((first, 280), (first + bend, 270), (first + bend + wrist, 210)):
                at.append(at[-1] + turn(angle) * size)
            figure = dict(zip(("shoulder_N", "elbow_N", "wrist_N", "fingers_N"), map(tuple, at)))
            pen = fighter.Pen(fighter.BEAST["size"])
            fighter.arm(pen, figure, "N", 76)
            image = pen.done()
            shape = Shape(Layer(image, (0, 0, *image.size)), image.size)
            found = limb(shape, *sorted(shape.ends(), key=lambda p: np.hypot(*(p - at[0] * fighter.SCALE))), "arm")
            for joint, truth in zip(found, at):
                self.near(joint, truth * fighter.SCALE, 0.022, image.size, f"bend {bend}")

    def test_style_and_facing(self):
        self.assertEqual([RIGS[n]["skeleton"]["style"] for n in FIGURES], ["beast", "beast", "upright"])
        self.assertEqual({RIGS[n]["skeleton"]["facing"] for n in FIGURES}, {"left"})
        for name in ("beast", "upright"):
            folder = copy(name)
            for path in folder.glob("*.png"):
                ImageOps.mirror(load_rgba(path)).save(path)
            rig, width = import_fighter(folder, folder / "out", log=quiet), RIGS[name]["canvas"][0]
            self.assertEqual((rig["skeleton"]["style"], rig["skeleton"]["facing"]), (name, "right"))
            for bone in ("shin_N", "hand_F", "head"):
                x, y = rig["skeleton"]["bones"][bone]["at"]
                self.near((width - x, y), RIGS[name]["skeleton"]["bones"][bone]["at"], 0.012, rig["canvas"], f"mirrored {name} {bone}")
        code, _, _ = command("import-fighter", ART / "upright", "-o", ART / "forced", "--style", "beast", "--facing", "right")
        skeleton = json.loads((ART / "forced" / "rig.json").read_text(encoding="utf-8"))["skeleton"]
        self.assertEqual((code, skeleton["style"], skeleton["facing"]), (0, "beast", "right"))


class FighterRig(unittest.TestCase):
    def test_rig_follows_the_contract(self):
        for name, rig in RIGS.items():
            own, bones = parts(rig), rig["skeleton"]["bones"]
            self.assertEqual(rig["version"], 1)
            self.assertEqual(list(own), [n for n in LAYERS if n in own])
            self.assertEqual(set(own), {p.stem for p in (ART / name).glob("*.png")} - {"flat"})
            for pid, part in own.items():
                self.assertTrue((ART / "out" / name / part["file"]).is_file())
                self.assertTrue(set(part["bones"]) <= set(bones), pid)
                if "chain" in part:
                    self.assertIn(part["chain"], rig["physics"])
            self.assertIsNone(bones["hips"]["parent"])
            for bone in bones.values():
                self.assertIn(bone["parent"], [None, *bones])
            self.assertEqual(bones["weapon_N"]["parent"] if "weapon_N" in bones else "hand_N", "hand_N")
            for key in ("head", "chin", "neck", "hips", "eyes", "mouth"):  # 描画側が読む
                self.assertIn(key, rig["anchors"])
            for picture in ("contact.jpg", "joints.jpg", "compare.jpg"):
                self.assertTrue((ART / "out" / name / picture).is_file())
        self.assertEqual(parts(RIGS["beast"])["weapon_sheathed"]["bones"], ["hips", "torso"])

    def test_claw_fighter_has_no_knife(self):
        self.assertFalse(set(fighter.DRAW) & set(parts(RIGS["claw"])))
        self.assertNotIn("weapon_N", RIGS["claw"]["skeleton"]["bones"])
        self.assertFalse([p for p in RIGS["claw"]["parts"] if "rest" in p])

    def test_comparison_leaves_out_the_second_drawing(self):
        code, out, _ = command("import-fighter", ART / "beast", "-o", ART / "compared", "--source", ART / "beast" / "flat.png")
        self.assertEqual(code, 0)
        self.assertIn("character: 0.0 / 255", out)

    def test_four_layers_are_enough(self):
        folder = copy("beast", *[n for n in LAYERS if n not in ("torso", "head", "leg_N", "leg_F")])
        rig = import_fighter(folder, folder / "out", log=quiet)
        self.assertEqual(set(rig["skeleton"]["bones"]), {"hips", "torso", "head", "thigh_N", "shin_N", "foot_N", "thigh_F", "shin_F", "foot_F"})
        self.assertEqual(rig["physics"], {})

    def test_a_knife_without_the_hand_that_draws_it(self):
        folder = copy("beast", "arm_N@draw")
        rig = import_fighter(folder, folder / "out", log=quiet)
        bone, hand = (rig["skeleton"]["bones"][k] for k in ("weapon_N", "hand_N"))
        middle = np.add(hand["at"], hand["tip"]) / 2
        self.assertLess(np.hypot(*(middle - bone["at"])), 3)  # 手のひらの中
        self.assertLess(bone["tip"][0], bone["at"][0] - 100)  # 刃は前へ

    def test_layers_of_no_use_are_named_and_left_out(self):
        said = []
        folder = copy("upright", "arm_F")
        rig = import_fighter(folder, folder / "out", log=said.append)
        self.assertNotIn("weapon_F", parts(rig))
        self.assertTrue(any("weapon_F" in line for line in said))

    def test_overrides_are_kept_until_taken_back(self):
        folder, sheet = copy("beast"), ART / "fix.json"
        out = folder / "out"
        sheet.write_text('{"lower_N": [500, 540], "arm_N@draw.lower_N": [800, 350], "hand_F.tip": [170, 730], "tail.tip": [980, 250], '
                         '"ground": 750}', encoding="utf-8")
        self.assertEqual(command("import-fighter", folder, "-o", out, "--joints", sheet)[0], 0)
        self.assertEqual(command("import-fighter", folder, "-o", out)[0], 0)  # 2 回目は指定なし
        rig = json.loads((out / "rig.json").read_text(encoding="utf-8"))
        bones, own = rig["skeleton"]["bones"], parts(rig)
        self.assertEqual((bones["lower_N"]["at"], bones["upper_N"]["tip"]), ([500, 540], [500, 540]))
        self.assertEqual(bones["hand_F"]["tip"], [170, 730])
        self.assertEqual(own["arm_N@draw"]["rest"]["lower_N"]["at"], [800, 350])
        self.assertEqual(own["tail"]["tip"], [980, 250])
        self.assertEqual(rig["skeleton"]["ground"], 750)
        sheet.write_text('{"lower_N": null}', encoding="utf-8")
        self.assertEqual(command("import-fighter", folder, "-o", out, "--joints", sheet)[0], 0)
        rig = json.loads((out / "rig.json").read_text(encoding="utf-8"))
        self.assertEqual(rig["skeleton"]["bones"]["lower_N"]["at"], RIGS["beast"]["skeleton"]["bones"]["lower_N"]["at"])
        self.assertEqual(rig["skeleton"]["ground"], 750)

    def test_mistakes_are_named(self):
        def fails(text, *args):
            code, _, err = command("import-fighter", *args)
            self.assertEqual(code, 1)
            self.assertIn(text, err)

        out = ART / "never"
        fails("missing in", copy("beast", "torso"), "-o", out)
        fails("No such folder", ART / "nowhere", "-o", out)
        folder = copy("beast")
        load_rgba(folder / "head.png").crop((0, 0, 400, 400)).save(folder / "head.png")
        fails("full canvas", folder, "-o", out)
        folder = copy("beast")
        load_rgba(folder / "torso.png").convert("RGB").save(folder / "torso.png")
        fails("no transparent background", folder, "-o", out)
        fails("No such picture", ART / "beast", "-o", out, "--source", ART / "gone.png")
        for text, wrong in (('{"elbow": [1, 2]}', "unknown elbow"), ('{"lower_N": 3}', "[x, y]"), ("{", "not valid JSON"), ("[]", "an object")):
            (ART / "bad.json").write_text(text, encoding="utf-8")
            fails(wrong, ART / "claw", "-o", out, "--joints", ART / "bad.json")
        self.assertFalse((out / "rig.json").exists())


class Atlas(unittest.TestCase):
    def test_cells_stay_apart_and_inside(self):
        sizes = {p["id"]: p["rect"][2:] for p in RIGS["beast"]["parts"]}
        for limit in (2048, 300):
            size, rects, patch = baking.layout(sizes, limit, 1.0, 64)
            self.assertLessEqual(max(size), limit)
            taken = np.zeros(size[::-1], int)
            for x, y, w, h in [*rects.values(), patch]:
                self.assertTrue(x >= 1 and y >= 1 and x + w < size[0] and y + h < size[1])
                taken[y - 1: y + h + 1, x - 1: x + w + 1] += 1
            self.assertEqual(taken.max(), 1)

    def test_edges_keep_their_colour(self):
        image = Image.new("RGBA", (40, 40), (0, 0, 0, 0))
        image.paste((200, 80, 40, 255), (10, 10, 30, 30))
        atlas = baking.build_atlas({"a": image}, {"a": (2, 2, 40, 40)}, (48, 48))
        self.assertEqual(atlas[5, 5].tolist(), [200, 80, 40, 0])
        self.assertEqual(atlas[20, 20].tolist(), [200, 80, 40, 255])

    def test_coverage_marks_every_visible_block(self):
        image = Image.new("RGBA", (80, 40), (0, 0, 0, 0))
        image.putpixel((79, 39), (255, 255, 255, 255))
        mask = baking.coverage(image, (0, 0, 80, 40))
        self.assertEqual(mask["size"], [20, 10])
        self.assertEqual(np.flatnonzero(np.frombuffer(baking.base64.b64decode(mask["data"]), np.uint8)).tolist(), [199])

    def test_painter_puts_the_origin_on_the_ground(self):
        atlas = np.full((8, 8, 4), 255, np.uint8)
        corners = np.array([[-10, 0], [10, 0], [10, 30], [-10, 30]], np.float32)
        frame = baking.Frame(corners, np.full((4, 2), 0.5, np.float32), np.full((4, 4), (255, 0, 0, 128), np.uint8),
                             np.array([0, 1, 2, 0, 2, 3], np.uint16))
        canvas = np.zeros((60, 60, 3), np.float32)
        baking.Painter(atlas, 1.0, 1.0).draw(canvas, frame, 30, 50)
        ys, xs = np.nonzero(canvas[..., 0] > 60)
        self.assertEqual((xs.min(), xs.max(), ys.min(), ys.max()), (20, 39, 20, 49))
        self.assertAlmostEqual(float(canvas[35, 30, 0]), 128, delta=1)  # 2 枚の三角形の境目も二重に塗らない
        self.assertAlmostEqual(float(canvas[35, 30, 1]), 0, delta=1)


    def test_folded_cloth_does_not_erase_what_is_behind_it(self):
        """深く曲げた袖では 1 枚のメッシュが自分に重なる。透明な側が上に来ても、下の絵は残る。"""
        atlas = np.zeros((8, 16, 4), np.uint8)
        atlas[:, :8] = 255
        square = np.array([[0, 0], [20, 0], [20, 20], [0, 20]], np.float32)
        frame = baking.Frame(np.tile(square, (2, 1)), np.repeat([[0.25, 0.5], [0.75, 0.5]], 4, axis=0).astype(np.float32),
                             np.full((8, 4), 255, np.uint8), np.array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7], np.uint16))
        canvas = np.zeros((40, 40, 3), np.float32)
        baking.Painter(atlas, 1.0, 1.0).draw(canvas, frame, 10, 30)
        self.assertGreater(canvas[12:28, 12:28].min(), 250)

    def test_the_preview_shows_every_hit(self):
        frames = [baking.Frame(np.zeros((0, 2)), np.zeros((0, 2)), np.zeros((0, 4), np.uint8), np.zeros(0, np.uint16))] * 31
        shown = baking.moments(baking.Action("attack1", 1.0, False, [0.3, 0.42], frames), 30, 7)
        self.assertEqual([label for _, label, hit in shown if hit], ["0.30s HIT", "0.43s HIT"])
        self.assertEqual((shown[0][1], shown[-1][1]), ("0.00s", "1.00s"))


@unittest.skipUnless(shutil.which("node"), "needs Node.js")
class Bake(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = ART / "baked"
        cls.results = {}
        for name in ("beast", "claw", "upright"):
            pictures = ("--preview", cls.out / "beast.jpg", "--strip", "idle", "--every", "12") if name == "beast" else ()
            cls.results[name] = command("bake", ART / "out" / name / "rig.json", "-o", cls.out, "--name", name, *pictures)

    def mesh(self, name):
        data = (self.out / f"{name}.mesh").read_bytes()
        self.assertEqual(data[:4], b"UGMS")
        start = 8 + int.from_bytes(data[4:8], "little")
        return json.loads(data[8:start]), data, start

    def test_every_action_is_written(self):
        for name, (code, _, err) in self.results.items():
            self.assertEqual((code, err), (0, ""))
            info = json.loads((self.out / f"{name}.json").read_text(encoding="utf-8"))
            self.assertEqual((info["name"], info["fps"], info["height"], info["style"]), (name, 30, 280, RIGS[name]["skeleton"]["style"]))
            self.assertIn("idle", info["actions"])
            table, data, start = self.mesh(name)
            self.assertEqual(set(table), set(info["actions"]))
            atlas = np.asarray(Image.open(self.out / f"{name}.png"))
            self.assertEqual(list(atlas.shape), [*info["size"][::-1], 4])
            for action, frames in table.items():
                about = info["actions"][action]
                self.assertEqual(len(frames), about["frames"])
                self.assertEqual(len(frames), round(about["seconds"] * 30) + (0 if about["loop"] else 1))
                self.assertTrue(all(0 < t < about["seconds"] for t in about["hits"]))
                for at, v, i in frames:
                    points = np.frombuffer(data, "<f4", v * 4, start + at)
                    index = np.frombuffer(data, "<u2", i, start + at + v * 20)
                    self.assertTrue(np.isfinite(points).all() and i % 3 == 0 and index.max(initial=0) < v)
                    self.assertTrue((points[v * 2:] >= 0).all() and (points[v * 2:] <= 1).all())
        self.assertTrue((self.out / "beast.jpg").is_file() and (self.out / "beast-idle.jpg").is_file())

    def test_body_height_does_not_depend_on_the_pose(self):
        """立ち姿は指定の高さに、四つんばいは同じ体の大きさのまま低くなる。"""
        tall = {}
        for name in ("beast", "upright"):
            table, data, start = self.mesh(name)
            at, v, _ = table["idle"][0]
            y = np.frombuffer(data, "<f4", v * 2, start + at).reshape(v, 2)[:, 1]
            self.assertAlmostEqual(float(y.min()), 0, delta=20)
            tall[name] = float(np.ptp(y))
        self.assertTrue(250 < tall["upright"] < 340, tall)
        self.assertLess(tall["beast"], 0.85 * tall["upright"])

    def test_small_texture_and_chosen_actions(self):
        code, _, err = command("bake", ART / "out" / "claw" / "rig.json", "-o", self.out, "--name", "small", "--texture", 256, "--actions", "idle")
        self.assertEqual((code, err), (0, ""))
        info = json.loads((self.out / "small.json").read_text(encoding="utf-8"))
        self.assertLessEqual(max(info["size"]), 256)
        self.assertEqual(list(info["actions"]), ["idle"])

    def test_mistakes_are_named(self):
        rig = ART / "out" / "claw" / "rig.json"
        plain = ART / "plain.json"
        plain.write_text('{"version": 1, "name": "x", "parts": []}', encoding="utf-8")
        for text, *args in (("has no skeleton", plain), ("No such file", ART / "gone.json"), ("No action dance", rig, "--strip", "dance"),
                            ("dance", rig, "--actions", "dance"), ("go together", rig, "--godot", "godot"),
                            ("No project.godot", rig, "--godot", "godot", "--project", ART, "--script", "res://clip.gd"),
                            ("must be positive", rig, "--height", "0")):
            code, _, err = command("bake", args[0], "-o", ART / "none", *args[1:])
            self.assertEqual(code, 1, text)
            self.assertIn(text, err)

    @unittest.skipUnless(os.environ.get("GODOT"), "set GODOT to the Godot console program")
    def test_godot_reads_what_was_packed(self):
        project = ART / "game"
        (project / "units").mkdir(parents=True)
        (project / "project.godot").write_text('config_version=5\n\n[application]\nconfig/name="t"\n', encoding="utf-8")
        (project / "clip.gd").write_text("extends Resource\n@export var frames: Dictionary\n@export var atlas: Texture2D\n", encoding="utf-8")
        (project / "read.gd").write_text(
            'extends SceneTree\nfunc _initialize():\n\tvar c = load("res://units/Wolf.res")\n\tvar f = c.frames.idle[0]\n'
            '\tprint("read ", c.frames.idle.size(), " ", c.atlas.get_width(), " ", f[0] is PackedInt32Array, f[1] is PackedVector2Array, '
            'f[2] is PackedVector2Array, f[3] is PackedColorArray, f[1].size() == f[3].size(), f[1][0])\n\tquit()\n', encoding="utf-8")
        code, _, err = command("bake", ART / "out" / "beast" / "rig.json", "-o", project / "units", "--name", "Wolf", "--actions", "idle",
                               "--godot", os.environ["GODOT"], "--project", project, "--script", "res://clip.gd")
        self.assertEqual((code, err), (0, ""))
        said = baking.run([os.environ["GODOT"], "--headless", "--path", project, "--script", "res://read.gd"], "read.gd")
        info = json.loads((project / "units" / "Wolf.json").read_text(encoding="utf-8"))
        self.assertIn(f"read {info['actions']['idle']['frames']} {info['size'][0]} truetruetruetruetrue", said)


if __name__ == "__main__":
    unittest.main()
