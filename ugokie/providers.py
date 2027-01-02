"""EnjakuAI image editing, layer decomposition and background removal.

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


BASE = "https://www.enjakuai.com"
API = BASE + "/workspace/api/generate"


class _SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if req.has_header("X-model-key") or not newurl.startswith("https://"):
            raise ProviderError("Unexpected service redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPENER = urllib.request.build_opener(_SafeRedirect)


class ProviderError(RuntimeError):
    pass


@dataclass
class RawLayer:
    image: Image.Image
    #: 入力画像内の位置を割合 x, y, w, h で表す。(0, 0, 1, 1) = 全体。
    box: tuple = (0.0, 0.0, 1.0, 1.0)
    name: str = ""


def _request(url: str, headers: dict, body: Optional[dict] = None, timeout: int = 300, raw: Optional[bytes] = None):
    if not url.startswith("https://"):
        raise ProviderError("Refusing a non-HTTPS address from the service")
    data = json.dumps(body).encode() if body is not None else raw
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "ugokie/1", **headers})
    if body is not None:
        req.add_header("Content-Type", "application/json")
    return _OPENER.open(req, timeout=timeout)


def call_json(url: str, headers: dict, body: Optional[dict] = None, timeout: int = 300, tries: int = 1) -> dict:
    """`tries` > 1 は読み取り専用。送信を繰り返すと二重に課金されることがある。"""
    for attempt in range(tries):
        try:
            with _request(url, headers, body, timeout) as res:
                return json.load(res)
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code != 429 or attempt + 1 == tries:
                raise ProviderError(f"EnjakuAI HTTP {e.code}") from None
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as e:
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
    env = "ENJAKUAI_MODEL_KEY"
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

    @classmethod
    def key(cls) -> str:
        value = os.environ.get(cls.env, "").strip()
        if not value:
            raise ProviderError(f"EnjakuAI needs the environment variable {cls.env}")
        return value

    def split(self, image: Image.Image, slots: Sequence) -> List[RawLayer]:
        raise NotImplementedError

    def settings(self) -> dict:
        """画像とスロット以外で結果を変えるもの。キャッシュキーの一部になる。"""
        return {"id": self.id}


def _upload(image: Image.Image, auth: dict) -> str:
    buf = io.BytesIO()
    image.save(buf, "PNG")
    headers = {**auth, "Content-Type": "image/png"}
    try:
        with _request(f"{API}/upload?kind=image&name=layer.png", headers, raw=buf.getvalue()) as res:
            attachment = json.load(res).get("attachment") or {}
    except (OSError, ValueError) as exc:
        raise ProviderError("EnjakuAI upload failed") from exc
    if not attachment.get("id"):
        raise ProviderError("Missing EnjakuAI upload ID")
    return attachment["id"]


def generate(image, prompt, params, *, kind="image", minutes=10):
    auth = {"X-Model-Key": Provider.key(), "X-Phoenix-Lang": "en"}
    catalog = call_json(f"{API}/models", auth, tries=3)
    field = "images" if kind == "image" else "image"
    for series in catalog.get("series", []):
        for mode in series.get("modes", []):
            if mode.get("group") != kind or not mode.get("model"):
                continue
            if kind == "image" and mode["model"] != MODEL:
                continue
            if not any(ref.get("field") == field for ref in mode.get("refs", [])):
                continue
            options = {p["name"]: p.get("options") for p in mode.get("params", [])}
            if kind == "matting" and options:
                continue
            if all(k in options and (not options[k] or v in options[k]) for k, v in params.items()):
                return _submit(image, auth, kind, mode["model"], prompt, params, field, minutes)
    raise ProviderError(f"EnjakuAI has no compatible {kind} mode for this request")


def _submit(image, auth, kind, model, prompt, params, field, minutes):
    upload = _upload(image, auth)
    body = {"kind": kind, "model": model, "prompt": prompt, "params": params, "refs": {field: [upload]}}
    state = call_json(f"{API}/submit", auth, body).get("generation") or {}
    job = state.get("id")
    if not job:
        raise ProviderError("Missing EnjakuAI generation ID")
    deadline = time.monotonic() + minutes * 60
    while True:
        if state.get("status") in ("failed", "cancelled", "canceled"):
            raise ProviderError(f"EnjakuAI {kind} job {job} failed")
        if state.get("status") == "completed":
            results = state.get("results")
            if not isinstance(results, list) or not results or not all(isinstance(u, str) and u for u in results):
                raise ProviderError(f"EnjakuAI job {job} returned no usable images")
            return [urllib.parse.urljoin(BASE, url) for url in results]
        if time.monotonic() >= deadline:
            raise ProviderError(f"Check EnjakuAI job {job} before resubmitting")
        time.sleep(3)
        url = f"{API}/record/{urllib.parse.quote(str(job), safe='')}"
        state = call_json(url, auth, tries=4).get("generation") or {}


MODEL = "nano-banana-3"


class _EnjakuAI(Provider):
    model = MODEL
    ratios = {"1:1": 1, "3:4": 3 / 4, "2:3": 2 / 3, "9:16": 9 / 16, "4:3": 4 / 3}

    def ratio(self, image: Image.Image) -> str:
        return min(self.ratios, key=lambda k: abs(self.ratios[k] - image.width / image.height))

    def run(self, image, prompt, minutes=10, *, layers=False):
        params = {"aspectRatio": self.ratio(image), "imageSize": "2K", "transparent_layers": layers}
        return generate(image, prompt, params, minutes=minutes)


class EnjakuAINanoBanana3(_EnjakuAI):
    """1 回の呼び出しで、透明レイヤーを何枚も返してもらう。"""
    id = "enjakuai-nb3"
    follows_order = True
    mixes_order = True
    drifts = True
    two_sets = True
    backdrop = (150, 160, 175)
    note = "Nano Banana 3 on EnjakuAI. Splits the figure in two calls, so that nothing is missing under the arms."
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
        picture, (x0, y0, x1, y1) = self.framed(image)
        urls = self.run(picture, self.ask.format(count=len(slots), rules=RULES, layers=numbered(slots)), minutes=15, layers=True)
        if len(urls) < 2:
            raise ProviderError("EnjakuAI returned one flat picture instead of layers")

        def one(url):
            layer = fetch_image(url)
            w, h = layer.size
            return RawLayer(layer.crop((round(x0 * w), round(y0 * h), round(x1 * w), round(y1 * h))))

        with ThreadPoolExecutor(4) as pool:
            return list(pool.map(one, urls))


class EnjakuAIIsolate(_EnjakuAI):
    """レイヤーモデルの代わりに普通の画像編集を使う。1 レイヤーにつき 1 回、他をすべて消してもらう。

    返る絵は不透明なので、無地の背景は呼び出し側で切り抜く。"""
    id = "enjakuai-isolate"
    follows_order = True
    drifts = True
    note = "EnjakuAI edits and removes the background of each part separately."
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

        def one(slot):
            if slot.name in ("background", "context"):
                return RawLayer(image.convert("RGBA"))
            if slot.name == "figure":  # ポーズに必要なのは腕だけ
                return RawLayer(Image.new("RGBA", image.size, (0, 0, 0, 0)))
            return RawLayer(matte.remove_background(self.edit(image, self.ask.format(what=slot.describe))))

        with ThreadPoolExecutor(4) as pool:
            return list(pool.map(one, slots))


PROVIDERS = {p.id: p for p in (EnjakuAINanoBanana3(), EnjakuAIIsolate())}
