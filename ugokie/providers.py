"""1 枚の絵を透明レイヤーに分けるモデルを、小さな共通インターフェースでまとめたもの。

    provider.split(image, slots) -> [RawLayer, ...]   奥から手前へ

キーは環境変数からのみ読み、表示もファイルへの保存もしない。
"""
from __future__ import annotations

import base64
import io
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import List, Optional, Sequence

from PIL import Image


class ProviderError(RuntimeError):
    pass


@dataclass
class RawLayer:
    image: Image.Image
    #: 入力画像内の位置を割合 x, y, w, h で表す。(0, 0, 1, 1) = 全体。
    box: tuple = (0.0, 0.0, 1.0, 1.0)
    name: str = ""


def data_uri(image: Image.Image) -> str:
    buf = io.BytesIO()
    image.convert("RGB").save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def _request(url: str, headers: dict, body: Optional[dict] = None, timeout: int = 300, raw: Optional[bytes] = None):
    if not url.startswith("https://"):
        raise ProviderError("Refusing a non-HTTPS address from the service")
    data = json.dumps(body).encode() if body is not None else raw
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "ugokie/1", **headers})
    if body is not None:
        req.add_header("Content-Type", "application/json")
    return urllib.request.urlopen(req, timeout=timeout)


def call_json(url: str, headers: dict, body: Optional[dict] = None, timeout: int = 300, tries: int = 1) -> dict:
    """`tries` > 1 は読み取り専用。送信を繰り返すと二重に課金されることがある。"""
    for attempt in range(tries):
        try:
            with _request(url, headers, body, timeout) as res:
                return json.load(res)
        except urllib.error.HTTPError as e:
            text = e.read()[:400].decode("utf-8", "replace")
            if e.code < 500 and e.code != 429 or attempt + 1 == tries:
                raise ProviderError(f"HTTP {e.code}: {text}") from None
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt + 1 == tries:
                raise ProviderError(f"Network error: {e}") from None
        time.sleep(3 * (attempt + 1))
    raise ProviderError("unreachable")


def fetch_image(url: str) -> Image.Image:
    if url.startswith("data:"):
        raw = base64.b64decode(url.split(",", 1)[1])
    else:
        for attempt in range(4):
            try:
                with _request(url, {}, timeout=120) as res:
                    raw = res.read(80_000_000)
                break
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                if attempt == 3:
                    raise ProviderError(f"Could not download a layer: {e}") from None
                time.sleep(2 * (attempt + 1))
    with Image.open(io.BytesIO(raw)) as im:
        return im.convert("RGBA")


def numbered(slots: Sequence) -> str:
    return "\n".join(f"Layer {i}: {s.describe}" for i, s in enumerate(slots))


RULES = (
    "This is preparation for 2D puppet animation. Every layer keeps the exact position, scale, line art "
    "and colours it has in the input. Do not restyle, crop, zoom or recentre anything. Where one layer "
    "hides another, paint the hidden part of the lower layer completely in the same style. Every layer "
    "except layer 0 is transparent outside its subject, with clean antialiased edges and no halo, "
    "checkerboard or shadow. Nothing appears in two layers. Stacked in order they rebuild the input."
)


class Provider:
    id = ""
    env = ""
    #: 要求したレイヤーを、要求した順番どおりに返すか。
    follows_order = False
    #: 枚数は合っていても順番が入れ替わることがあるか。あれば絵を見て見分ける。
    mixes_order = False
    #: 拡大やずれが起こりうるので、入力への位置合わせが必要か。
    drifts = False
    max_layers = 6
    #: 全身を、奥と手前の 2 回に分けて頼むか。腕の下まで描かせるため。
    two_sets = False
    #: 透明な絵を渡すときに敷く色。
    backdrop = (236, 236, 236)
    note = ""

    def key(self) -> str:
        value = os.environ.get(self.env, "").strip()
        if not value:
            raise ProviderError(f"{self.id} needs the environment variable {self.env}")
        return value

    def split(self, image: Image.Image, slots: Sequence) -> List[RawLayer]:
        raise NotImplementedError

    def settings(self) -> dict:
        """画像とスロット以外で結果を変えるもの。キャッシュキーの一部になる。"""
        return {"id": self.id}


class _Atlas(Provider):
    env = "ATLASCLOUD_API_KEY"
    base = "https://api.atlascloud.ai/api/v1/model"

    def run(self, body: dict) -> dict:
        auth = {"Authorization": f"Bearer {self.key()}"}
        first = call_json(f"{self.base}/generateImage", auth, body)
        data = first.get("data", first)
        job = data.get("id")
        if not job:
            raise ProviderError(f"No job id: {str(first.get('message') or first.get('msg'))[:300]}")
        deadline = time.time() + 900
        while time.time() < deadline:
            time.sleep(3)
            res = call_json(f"{self.base}/prediction/{job}", auth, tries=4)
            data = res.get("data", res)
            status = data.get("status")
            if status in ("completed", "succeeded"):
                return data
            if status in ("failed", "timeout", "canceled"):
                raise ProviderError(f"Job {job} {status}: {str(data.get('error'))[:300]}")
        raise ProviderError(f"Job {job} is still running after 15 minutes")


class AtlasNanoBanana3(_Atlas):
    id = "atlas-nb3"
    follows_order = True
    drifts = True
    model = "google/nano-banana-3/layer-decomposition"
    note = "Nano Banana 3 on Atlas Cloud. 3-6 described layers per call; paints hidden areas."

    def settings(self):
        return {"id": self.id, "model": self.model, "resolution": "2k", "rules": RULES}

    def split(self, image, slots):
        out = self.run({
            "model": self.model, "image": data_uri(image), "layers": [s.describe for s in slots],
            "resolution": "2k", "thinking_level": "high", "prompt": RULES,
        })
        return [RawLayer(fetch_image(u)) for u in out.get("outputs") or []]


class AtlasSeedream(_Atlas):
    id = "atlas-seedream"
    max_layers = 30
    model = "bytedance/seedream-v5.5/layer-decomposition"
    note = "Seedream 5.5 on Atlas Cloud. Up to 99 named, boxed layers; the model decides the split."

    def settings(self):
        return {"id": self.id, "model": self.model}

    def split(self, image, slots):
        wanted = "; ".join(s.describe for s in slots[1:])
        out = self.run({
            "model": self.model, "image": data_uri(image), "resolution": "2k",
            "num_images": max(2, len(slots) + 4),
            "prompt": f"Split this character for 2D puppet animation into these separate layers: {wanted}. "
                      "Complete the parts of each layer that other layers cover.",
        })
        urls, meta = out.get("outputs") or [], out.get("layers") or []
        layers = []
        for i, url in enumerate(urls):
            info = meta[i] if i < len(meta) else {}
            box = (0.0, 0.0, 1.0, 1.0)
            # ピクセルの矩形は返された基準画像が基準。正規化された値ならいつでも使える。
            norm = (info.get("bounding_box") or {}).get("normalized")
            if norm and len(norm) == 4:
                x0, y0, x1, y1 = (v / 1000 for v in norm)
                box = (x0, y0, x1 - x0, y1 - y0)
            absolute = (info.get("bounding_box") or {}).get("absolute")
            if absolute and len(absolute) == 4 and layers:
                bw, bh = layers[0].image.size
                x0, y0, x1, y1 = absolute
                box = (x0 / bw, y0 / bh, (x1 - x0) / bw, (y1 - y0) / bh)
            layers.append(RawLayer(fetch_image(url), box, info.get("name") or ("background" if i == 0 else "")))
        return layers


class _Fal(Provider):
    env = "FAL_KEY"

    def run(self, model: str, body: dict) -> dict:
        auth = {"Authorization": f"Key {self.key()}"}
        job = call_json(f"https://queue.fal.run/{model}", auth, body)
        status_url, result_url = job.get("status_url"), job.get("response_url")
        # このリクエストにはキーが付くので、fal 自身のホストにだけ送る。
        if not all(str(u).startswith("https://queue.fal.run/") for u in (status_url, result_url)):
            raise ProviderError("Unexpected address in the fal response")
        deadline = time.time() + 900
        while time.time() < deadline:
            time.sleep(2)
            state = call_json(status_url, auth, tries=4)
            if state.get("status") == "COMPLETED":
                if state.get("error"):
                    raise ProviderError(f"fal job failed: {str(state['error'])[:300]}")
                return call_json(result_url, auth, tries=4)
        raise ProviderError("fal job is still running after 15 minutes")


class FalQwenLayered(_Fal):
    id = "fal-qwen"
    max_layers = 10
    model = "fal-ai/qwen-image-layered"
    note = "Qwen-Image-Layered on fal. 1-10 unnamed layers; the split cannot be described."

    def settings(self):
        return {"id": self.id, "model": self.model, "seed": 7}

    def split(self, image, slots):
        out = self.run(self.model, {
            "image_url": data_uri(image), "num_layers": min(len(slots), self.max_layers),
            "prompt": "anime character: " + ", ".join(s.name.replace("_", " ") for s in slots),
            "output_format": "png", "seed": 7,
        })
        return [RawLayer(fetch_image(i["url"])) for i in out.get("images") or []]


class FalIdeogram(_Fal):
    id = "fal-ideogram"
    max_layers = 30
    model = "ideogram/v4.6/layerize"
    note = "Ideogram 4.6 Layerize on fal. Unnamed boxed layers guided by a prompt; aimed at designs."

    def settings(self):
        return {"id": self.id, "model": self.model}

    def split(self, image, slots):
        prompt = "Separate this character into: " + "; ".join(s.describe for s in slots[1:])
        out = self.run(self.model, {"image_url": data_uri(image), "prompt": prompt[:2048], "resolution": "2K"})
        w, h = out["width"], out["height"]
        layers = []
        for item in out.get("layers") or []:
            if item.get("type") != "image" or not item.get("image"):
                continue
            b = item["box"]
            picture = fetch_image(item["image"]["url"])
            box = (b["x"], b["y"], b["width"], b["height"])
            angle = float(item.get("rotation") or 0)
            if abs(angle) > 0.05:
                scale = picture.width / b["width"]
                picture = picture.rotate(-angle, Image.Resampling.BICUBIC, expand=True)
                nw, nh = picture.width / scale, picture.height / scale
                box = (b["x"] + (b["width"] - nw) / 2, b["y"] + (b["height"] - nh) / 2, nw, nh)
            layers.append(RawLayer(picture, (box[0] / w, box[1] / h, box[2] / w, box[3] / h)))
        return layers


class GeminiNanoBanana3(Provider):
    id = "gemini-nb3"
    env = "GEMINI_API_KEY"
    follows_order = True
    drifts = True
    model = "gemini-nano-banana-3"
    note = "Nano Banana 3 directly from Google."
    ratios = {"1:1": 1, "3:4": 3 / 4, "2:3": 2 / 3, "9:16": 9 / 16, "4:3": 4 / 3}

    def settings(self):
        return {"id": self.id, "model": self.model, "rules": RULES}

    def split(self, image, slots):
        ratio = min(self.ratios, key=lambda k: abs(self.ratios[k] - image.width / image.height))
        ask = f"Decompose this image into exactly {len(slots)} full-canvas layers, back to front.\n{RULES}\n{numbered(slots)}"
        out = call_json("https://generativelanguage.googleapis.com/v1beta/interactions",
                        {"x-goog-api-key": self.key()}, {
            "model": self.model,
            "input": [{"type": "image", "mime_type": "image/png", "data": data_uri(image).split(",", 1)[1]},
                      {"type": "text", "text": ask}],
            "generation_config": {"thinking_level": "high"},
            "response_format": {"type": "image", "mime_type": "image/png", "aspect_ratio": ratio, "image_size": "2K"},
        }, timeout=900)
        found: List[RawLayer] = []

        def walk(node):
            if isinstance(node, dict):
                if node.get("type") == "image" and isinstance(node.get("data"), str):
                    found.append(RawLayer(fetch_image("data:image/png;base64," + node["data"])))
                else:
                    for v in node.values():
                        walk(v)
            elif isinstance(node, list):
                for v in node:
                    walk(v)

        walk(out.get("steps", out))
        return found


class _Grsai(Provider):
    env = "GRSAI_API_KEY"
    base = "https://grsaiapi.com/v1/api"
    model = "nano-banana-3"
    ratios = {"1:1": 1, "3:4": 3 / 4, "2:3": 2 / 3, "9:16": 9 / 16, "4:3": 4 / 3}

    def ratio(self, image: Image.Image) -> str:
        return min(self.ratios, key=lambda k: abs(self.ratios[k] - image.width / image.height))

    def run(self, image: Image.Image, prompt: str, minutes: int = 10) -> List[str]:
        """1 回の生成。返った画像のアドレスを順番どおりに返す。"""
        auth = {"Authorization": f"Bearer {self.key()}"}
        job = call_json(f"{self.base}/generate", auth, {
            "model": self.model, "prompt": prompt, "replyType": "async", "images": [data_uri(image)],
            "aspectRatio": self.ratio(image), "imageSize": "2K"})
        if not job.get("id") or job.get("status") in ("failed", "violation"):
            raise ProviderError(f"Grsai refused: {str(job.get('error') or job.get('msg'))[:300]}")
        deadline = time.time() + minutes * 60
        while time.time() < deadline:
            time.sleep(3)
            state = call_json(f"{self.base}/result?id={urllib.parse.quote(str(job['id']))}", auth, tries=4)
            if state.get("status") == "succeeded":
                return [r["url"] for r in state.get("results") or []]
            if state.get("status") in ("failed", "violation"):
                raise ProviderError(f"Grsai {state['status']}: {str(state.get('error'))[:300]}")
        raise ProviderError(f"Grsai job {job['id']} is still running after {minutes} minutes")


class GrsaiNanoBanana3(_Grsai):
    """1 回の呼び出しで、透明レイヤーを何枚も返してもらう。"""
    id = "grsai-nb3"
    follows_order = True
    mixes_order = True
    drifts = True
    two_sets = True
    backdrop = (150, 160, 175)
    note = "Nano Banana 3 on Grsai. Splits the figure in two calls, so that nothing is missing under the arms."
    ask = ("Decompose this image into exactly {count} separate full-canvas PNG images with real alpha transparency, "
           "one image per layer, back to front.\n{rules}\nEach thing belongs to exactly one layer. When an item is "
           "listed in one layer, erase it from all the others and paint what is behind it.\n{layers}")

    def settings(self):
        return {"id": self.id, "model": self.model, "rules": RULES, "ask": self.ask}

    def framed(self, image: Image.Image):
        """対応する縦横比になるまで縁を足した絵と、その中での元の絵の位置（割合）。"""
        want, (w, h) = self.ratios[self.ratio(image)], image.size
        if abs(w / h / want - 1) < 0.01:
            return image, (0.0, 0.0, 1.0, 1.0)
        wide, tall = max(w, round(h * want)), max(h, round(w / want))
        x, y = (wide - w) // 2, (tall - h) // 2
        out = Image.new("RGB", (wide, tall), image.convert("RGB").getpixel((0, 0)))
        out.paste(image, (x, y))
        return out, (x / wide, y / tall, (x + w) / wide, (y + h) / tall)

    def split(self, image, slots):
        self.key()
        picture, (x0, y0, x1, y1) = self.framed(image)
        urls = self.run(picture, self.ask.format(count=len(slots), rules=RULES, layers=numbered(slots)), minutes=15)
        if len(urls) < 2:
            raise ProviderError("Grsai returned one flat picture instead of layers; run the same command again")

        def one(url):
            layer = fetch_image(url)
            w, h = layer.size
            return RawLayer(layer.crop((round(x0 * w), round(y0 * h), round(x1 * w), round(y1 * h))))

        with ThreadPoolExecutor(4) as pool:
            return list(pool.map(one, urls))


class GrsaiIsolate(_Grsai):
    """レイヤーモデルの代わりに普通の画像編集を使う。1 レイヤーにつき 1 回、他をすべて消してもらう。

    返る絵は不透明なので、無地の背景は呼び出し側で切り抜く。"""
    id = "grsai-isolate"
    follows_order = True
    drifts = True
    note = "Nano Banana 3 image editing on Grsai, one call per layer; also needs ENJAKUAI_MODEL_KEY for cut-outs."
    ask = ("Edit the attached illustration into one layer for 2D puppet animation. Keep {what}. Erase everything else. "
           "What stays keeps its exact position, scale, line art, colours and shading in the same full frame: do not "
           "zoom, crop, rotate or recentre it. Where something else covered it, paint the hidden part complete in the "
           "same style. Behind it is one flat plain grey-blue background, #96A0AF, with no shadow and nothing else.")

    def settings(self):
        return {"id": self.id, "model": self.model, "ask": self.ask}

    def edit(self, image: Image.Image, prompt: str) -> Image.Image:
        return fetch_image(self.run(image, prompt)[0])

    def split(self, image, slots):
        from . import matte  # matte がこのモジュールを import するため、ここで読み込む
        self.key()
        if not matte.ready():
            raise ProviderError(f"{self.id} also needs {matte.ENV} to remove the backgrounds")

        def one(slot):
            if slot.name in ("background", "context"):
                return RawLayer(image.convert("RGBA"))
            if slot.name == "figure":  # ポーズに必要なのは腕だけ
                return RawLayer(Image.new("RGBA", image.size, (0, 0, 0, 0)))
            return RawLayer(matte.remove_background(self.edit(image, self.ask.format(what=slot.describe))))

        with ThreadPoolExecutor(4) as pool:
            return list(pool.map(one, slots))


PROVIDERS = {p.id: p for p in (AtlasNanoBanana3(), AtlasSeedream(), FalQwenLayered(), FalIdeogram(), GrsaiNanoBanana3(),
                               GeminiNanoBanana3(), GrsaiIsolate())}
