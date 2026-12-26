"""Writes the files the extension reads, from data/articles.parquet.

extension/map/0.bin ... 255.bin  positions (format described in extension/atlas.js)
extension/map/regions.json       name, color and label position of each region
extension/map/background.webp    every article drawn as a faint point
"""

import colorsys
import json
from pathlib import Path

import numpy as np
import polars as pl
from PIL import Image
from scipy.ndimage import gaussian_filter

OUT = Path("../extension/map")
WORLD = 65535
SHARDS = 256
IMAGE_SIZE = 4096
# Points outside this share of articles on each side are pulled in to the edge.
EDGE_SHARE = 0.0005
U32 = np.uint32


def hash_titles(titles: list[str]) -> tuple[np.ndarray, np.ndarray]:
    """The same hashes as hashTitle in extension/atlas.js, one byte column at a time."""
    encoded = [t.encode() for t in titles]
    length = np.array([len(e) for e in encoded])
    flat = np.frombuffer(b"".join(encoded), dtype=np.uint8)
    start = np.concatenate([[0], np.cumsum(length)[:-1]])
    a = np.full(len(titles), 0x811C9DC5, U32)
    b = np.full(len(titles), 0x9747B28C, U32)
    active = np.arange(len(titles))
    for i in range(length.max()):
        active = active[length[active] > i]
        byte = flat[start[active] + i].astype(U32)
        a[active] = (a[active] ^ byte) * U32(0x01000193)
        mixed = (b[active] ^ byte) * U32(0x5BD1E995)
        b[active] = mixed ^ (mixed >> U32(15))
    a ^= a >> U32(16)
    a *= U32(0x85EBCA6B)
    a ^= a >> U32(13)
    return a, ((b >> U32(8)) & U32(0xFFFF)).astype(np.uint16)


def to_world(position: np.ndarray) -> np.ndarray:
    low, high = np.quantile(position, [EDGE_SHARE, 1 - EDGE_SHARE], axis=0)
    span = (high - low).max() * 1.04
    centered = (position - (low + high) / 2) / span + 0.5
    return np.clip(centered * WORLD, 0, WORLD).astype(np.uint16)


def write_shards(titles: list[str], xy: np.ndarray, region: np.ndarray) -> None:
    h1, h2 = hash_titles(titles)
    order = np.argsort(h1, kind="stable")
    bounds = np.searchsorted(h1[order] >> U32(24), np.arange(SHARDS + 1))
    for shard in range(SHARDS):
        rows = order[bounds[shard] : bounds[shard + 1]]
        columns = [h1[rows].astype("<u4"), h2[rows], xy[rows, 0], xy[rows, 1], region[rows].astype("<u2")]
        (OUT / f"{shard}.bin").write_bytes(
            len(rows).to_bytes(4, "little") + b"".join(c.tobytes() for c in columns)
        )


def region_colors(count: int) -> np.ndarray:
    return np.array([colorsys.hls_to_rgb((i * 0.618034) % 1, 0.62, 0.7) for i in range(count)])


def write_background(xy: np.ndarray, region: np.ndarray, colors: np.ndarray) -> None:
    cell = xy.astype(np.int64) * IMAGE_SIZE // (WORLD + 1)
    flat = cell[:, 1] * IMAGE_SIZE + cell[:, 0]
    light = np.stack(
        [np.bincount(flat, colors[region, c], IMAGE_SIZE**2).reshape(IMAGE_SIZE, IMAGE_SIZE) for c in range(3)], axis=2
    )
    light = gaussian_filter(light, (0.7, 0.7, 0))
    density = light.sum(axis=2, keepdims=True)
    reference = np.quantile(density[density > 0.05], 0.97)
    brightness = np.clip(np.log1p(6 * density / reference) / np.log(7), 0, 1)
    hue = light / np.maximum(light.max(axis=2, keepdims=True), 1e-9)
    base = np.array([11, 13, 18]) / 255
    pixels = base + (hue * 0.5 - base) * brightness
    Image.fromarray((np.clip(pixels, 0, 1) * 255).astype(np.uint8)).save(OUT / "background.webp", quality=82)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    names = json.loads(Path("region_names.json").read_text())
    articles = pl.read_parquet("data/articles.parquet").with_columns(pl.col("title").str.replace_all("_", " "))
    # Regions without a name are drawn together as one unnamed region.
    region = np.minimum(articles["region"].to_numpy(), len(names))
    xy = to_world(articles.select("x", "y").to_numpy())
    colors = region_colors(len(names) + 1)
    colors[-1] = 0.6
    write_shards(articles["title"].to_list(), xy, region)
    write_background(xy, region, colors)
    regions = [
        {
            "name": name,
            "color": "#" + "".join(f"{round(c * 255):02x}" for c in colors[i]),
            "x": int(np.median(xy[region == i, 0])),
            "y": int(np.median(xy[region == i, 1])),
        }
        for i, name in enumerate([*names, None])
    ]
    (OUT / "regions.json").write_text(json.dumps(regions, indent=1))
    print(f"{len(articles):,} articles, {sum(f.stat().st_size for f in OUT.iterdir()) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
