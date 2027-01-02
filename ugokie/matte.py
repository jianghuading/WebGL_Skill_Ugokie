"""EnjakuAI background removal for opaque layers."""
import os

import numpy as np
from PIL import Image

from . import providers


def ready() -> bool:
    return bool(os.environ.get(providers.Provider.env, "").strip())


def is_opaque(image: Image.Image) -> bool:
    """レイヤーが枠いっぱいなら True。つまりサービスが背景まで描いている。"""
    return bool((np.asarray(image.getchannel("A")) > 250).mean() > 0.995)


def remove_background(image: Image.Image) -> Image.Image:
    urls = providers.generate(image.convert("RGB"), "", {}, kind="matting", minutes=3)
    out = providers.fetch_image(urls[0])
    return out if out.size == image.size else out.resize(image.size, Image.Resampling.LANCZOS)
