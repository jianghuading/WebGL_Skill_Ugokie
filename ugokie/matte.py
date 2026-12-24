"""透明部分なしで返ってきたレイヤーの背景を、EnjakuAi で切り抜く。"""
from __future__ import annotations

import io
import json
import os
import time
import urllib.parse

import numpy as np
from PIL import Image

from .providers import ProviderError, _request, call_json, fetch_image

ENV = "ENJAKUAI_MODEL_KEY"
BASE = "https://www.enjakuai.com"
API = BASE + "/workspace/api/generate"


def ready() -> bool:
    return bool(os.environ.get(ENV, "").strip())


def is_opaque(image: Image.Image) -> bool:
    """レイヤーが枠いっぱいなら True。つまりサービスが背景まで描いている。"""
    return bool((np.asarray(image.getchannel("A")) > 250).mean() > 0.995)


def matting_model(auth: dict) -> str:
    """どのモデルを使うかは、公開中の一覧で決める。"""
    for series in call_json(f"{API}/models", auth, tries=3).get("series", []):
        for mode in series.get("modes", []):
            if mode.get("group") == "matting":
                return mode["model"]
    raise ProviderError("EnjakuAi offers no matting model right now")


def remove_background(image: Image.Image) -> Image.Image:
    if not ready():
        raise ProviderError(f"Background removal needs the environment variable {ENV}")
    auth = {"X-Model-Key": os.environ[ENV].strip()}
    model = matting_model(auth)
    buf = io.BytesIO()
    image.convert("RGB").save(buf, "PNG")
    query = urllib.parse.urlencode({"kind": "image", "name": "layer.png"})
    with _request(f"{API}/upload?{query}", {**auth, "Content-Type": "image/png"}, raw=buf.getvalue()) as res:
        upload = json.load(res)["attachment"]["id"]
    job = call_json(f"{API}/submit", auth, {"kind": "matting", "model": model, "prompt": "", "params": {},
                                            "refs": {"image": [upload]}})["generation"]["id"]
    deadline = time.time() + 180
    while time.time() < deadline:
        time.sleep(3)
        state = call_json(f"{API}/record/{job}", auth, tries=4)["generation"]
        if state["status"] == "failed":
            raise ProviderError(f"Background removal failed: {str(state.get('error'))[:300]}")
        if state["status"] == "completed":
            out = fetch_image(urllib.parse.urljoin(BASE, state["results"][0]))
            return out if out.size == image.size else out.resize(image.size, Image.Resampling.LANCZOS)
    raise ProviderError(f"Background removal {job} is still running after 3 minutes")
