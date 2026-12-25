"""把同一套绿幕原画离线处理成紧凑的透明 PNG；不在手机端抠图。"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

source = Path(sys.argv[1])
assets = Path(__file__).resolve().parents[1] / "xiaozhan/assets"
preview = Image.new("RGB", (680, 4 * 348), "#edd3a7")


def key(sprite):
    # 以绿色超出红蓝的量估算遮罩。边缘保留一段过渡，避免发丝出现锯齿。
    rgb = np.asarray(sprite, dtype=np.float32)
    r, g, b = rgb.transpose(2, 0, 1)
    excess = g - np.maximum(r, b)
    opacity = np.clip((86 - excess) / 78, 0, 1)
    labels, count = ndimage.label(opacity > 0.45)
    if not count:
        raise ValueError("没有找到人物轮廓")
    largest = np.argmax(np.bincount(labels.ravel())[1:]) + 1
    opacity *= ndimage.binary_dilation(labels == largest, iterations=4)
    # 只在轮廓周围消除绿幕反光，保留黄衣服和皮肤本来的暖色。
    border = ~ndimage.binary_erosion(opacity > 0.99, iterations=3)
    rgb[:, :, 1] = np.where(border, np.minimum(g, 0.68*r + 0.32*b), g)
    rgba = np.dstack((rgb, opacity * 255)).astype("uint8")
    rgba[opacity == 0] = 0
    image = Image.fromarray(rgba)
    image = image.crop(image.getbbox())
    if not 0.66 < image.width / image.height < 1.03:
        raise ValueError(f"分割位置异常：{image.size}")
    image.thumbnail((530, 628), Image.Resampling.LANCZOS)
    return image.filter(ImageFilter.UnsharpMask(radius=1.1, percent=55, threshold=4))


for row, (scene, split, left, right) in enumerate([
    ("watch", 536, "left", "right"),
    ("tense", 535, "left-tense", "right-tense"),
    ("outcome", 547, "left-won", "right-lost"),
    ("reverse", 567, "left-lost", "right-won"),
]):
    pair = Image.open(source / f"couple-{scene}.jpg").convert("RGB")
    cut = round(pair.width * split / 1024)
    for col, (name, x0, x1) in enumerate([(left, 0, cut), (right, cut, pair.width)]):
        sprite = key(pair.crop((x0, 0, x1, pair.height)))
        print(name, sprite.size)
        sprite.save(assets / f"{name}.png", optimize=True)
        sprite.thumbnail((320, 330), Image.Resampling.LANCZOS)
        preview.paste(sprite, (col*340 + (340-sprite.width)//2, (row+1)*348-sprite.height-6), sprite)
preview.save(Path(__file__).with_name("portraits.jpg"), quality=94)
Image.open(source / "kitchen-empty.jpg").save(assets / "kitchen.png", optimize=True)
