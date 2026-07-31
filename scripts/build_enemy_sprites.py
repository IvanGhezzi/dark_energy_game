#!/usr/bin/env python3
"""Normalize generated chroma-key sheets into Phaser-ready RGBA spritesheets."""

from pathlib import Path
import shutil

import numpy as np
from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[1]
GENERATED_ROOT = ROOT / "Characters" / "Generated"
GAME_ROOT = ROOT / "prototype" / "assets" / "characters"
RAW_ROOT = Path(
    "/Users/ghezzi/.codex/generated_images/"
    "019f8e8f-d8df-7931-89de-bb7cbc61427b"
)

CELL_SIZE = 480

SPECS = {
    "guard": {
        "walking": {
            "grid": (4, 4),
            "front": "call_SR36ItffWzMY7TlzoehK5ese.png",
            "back": "call_BDw2FX8vAdNcepOyXtXoG0as.png",
            "left": "call_uRYKytw9ehJq9JTtFhXKVpjM.png",
            "fit": (350, 350),
        },
        "running": {
            "grid": (4, 3),
            "front": "call_imawPjmFPmObCGiyheiq1uvn.png",
            "back": "call_UDInE7kHasPBfKUoMnaOVksh.png",
            "left": "call_AYFiUCrWMuqmMStViZu48NZE.png",
            "fit": (380, 350),
        },
        "attacking": {
            "grid": (5, 2),
            "front": "call_tkozyyxA0Vshw27VoLLFxNwe.png",
            "back": "call_FZhQItFY5cwPrfWEwNByKRV6.png",
            "left": "call_ooi8Qwgsb2yb5JtVLi4mgU7t.png",
            "fit": (430, 370),
        },
    },
    "priest": {
        "walking": {
            "grid": (4, 4),
            "front": "call_CpK43l9HoszBFAb0s2uQ71Lt.png",
            "back": "call_YlUBL5hMNx25DVGWscjGbjoY.png",
            "left": "call_b3fEvEB1c3GQWG96VkBjGBiW.png",
            "fit": (350, 350),
        },
        "running": {
            "grid": (4, 3),
            "front": "call_Yt3wOsx0iugGh5ob4WJdchX4.png",
            "back": "call_tMTTDnKkwTHeb7mPlvHicyKT.png",
            "left": "call_oTAoTXFBYarmvxci78Set1Mo.png",
            "fit": (390, 355),
        },
        "attacking": {
            "grid": (5, 2),
            "front": "call_IXPJavi35uGJQ5b92Z4b1tGM.png",
            "back": "call_ApaBeL70EBrUDUWIOpCYdtbb.png",
            "left": "call_YL4Y0JhQTHkC88kRaR0uyAur.png",
            "fit": (430, 380),
        },
    },
    "townsman": {
        "walking": {
            "grid": (4, 4),
            "front": "call_1cLHwMtrEXsAmMOHt0lRsAiw.png",
            "back": "call_JYNEm5wBXi4luwSC7HYCYCF4.png",
            "left": "call_CNdliFJ6BEFwEgdmX1wM2LYf.png",
            "fit": (350, 350),
        },
    },
    "child": {
        "walking": {
            "grid": (4, 4),
            "front": "call_mIKxOs68ZC9nZXHaMqDo9emb.png",
            "back": "call_5UGRjbxevkRVGdUSFv3qrwnm.png",
            "left": "call_6vHo9cgKWahg7AblgkA6RN4q.png",
            "fit": (315, 315),
        },
    },
}


def remove_green(image: Image.Image) -> Image.Image:
    """Convert green chroma background to a soft alpha matte and despill edges."""
    rgb = np.asarray(image.convert("RGB")).astype(np.float32)
    red = rgb[:, :, 0]
    green = rgb[:, :, 1]
    blue = rgb[:, :, 2]
    dominance = green - np.maximum(red, blue)

    # Generated antialiasing blends the subject with the key color. Start the
    # matte close to neutral colors so no green outline survives on dark maps.
    alpha = np.clip((85.0 - dominance) / 77.0, 0.0, 1.0)
    alpha = np.where(green < 90.0, 1.0, alpha)
    alpha = np.where(alpha < 0.22, 0.0, alpha)

    edge = (alpha > 0.0) & (dominance > 4.0)
    rgb[:, :, 1] = np.where(
        edge,
        np.minimum(green, np.maximum(red, blue) + 6.0),
        green,
    )

    rgba = np.dstack((rgb.astype(np.uint8), (alpha * 255).astype(np.uint8)))
    return Image.fromarray(rgba, "RGBA")


def cluster_centers(weights: np.ndarray, count: int, extent: int) -> np.ndarray:
    """Find sprite-band centers even when a generated grid has uneven margins."""
    positions = np.flatnonzero(weights)
    if positions.size == 0:
        raise ValueError("Generated sheet has no foreground pixels")

    centers = np.linspace(positions.min(), positions.max(), count)
    coordinates = np.arange(extent)
    for _ in range(24):
        nearest = np.argmin(
            np.abs(coordinates[:, None] - centers[None, :]),
            axis=1,
        )
        updated = centers.copy()
        for index in range(count):
            selected = nearest == index
            total = weights[selected].sum()
            if total > 0:
                updated[index] = (
                    coordinates[selected] * weights[selected]
                ).sum() / total
        if np.allclose(updated, centers, atol=0.01):
            break
        centers = updated

    return centers


def split_frames(image: Image.Image, cols: int, rows: int) -> list[Image.Image]:
    rgba = np.asarray(image)
    mask = rgba[:, :, 3] > 12
    x_centers = np.linspace(
        image.width / (cols * 2),
        image.width - image.width / (cols * 2),
        cols,
    )
    y_centers = cluster_centers(mask.sum(axis=1), rows, image.height)

    # Run-length connected components avoid cutting a sword or spell ring that
    # crosses the nominal midpoint between two generated cells.
    runs = []
    parent = []
    previous = []

    def find(index):
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    def union(left, right):
        left_root = find(left)
        right_root = find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    for y in range(image.height):
        padded = np.pad(mask[y].astype(np.int8), (1, 1))
        changes = np.diff(padded)
        starts = np.flatnonzero(changes == 1)
        ends = np.flatnonzero(changes == -1)
        current = []
        for start, end in zip(starts, ends):
            index = len(runs)
            runs.append((y, int(start), int(end)))
            parent.append(index)
            current.append(index)
            for previous_index in previous:
                _, previous_start, previous_end = runs[previous_index]
                if previous_end >= start - 1 and previous_start <= end + 1:
                    union(index, previous_index)
        previous = current

    components = {}
    for index, run in enumerate(runs):
        components.setdefault(find(index), []).append(run)

    frame_runs = [[] for _ in range(cols * rows)]
    for component in components.values():
        area = sum(end - start for _, start, end in component)
        if area <= 1:
            continue
        center_x = sum(
            ((start + end - 1) * 0.5) * (end - start)
            for _, start, end in component
        ) / area
        center_y = sum(y * (end - start) for y, start, end in component) / area
        col = int(np.argmin(np.abs(x_centers - center_x)))
        row = int(np.argmin(np.abs(y_centers - center_y)))
        frame_runs[row * cols + col].extend(component)

    frames = []
    for assigned in frame_runs:
        if not assigned:
            frames.append(Image.new("RGBA", (1, 1)))
            continue
        min_x = min(start for _, start, _ in assigned)
        max_x = max(end for _, _, end in assigned)
        min_y = min(y for y, _, _ in assigned)
        max_y = max(y for y, _, _ in assigned) + 1
        frame_array = np.zeros((max_y - min_y, max_x - min_x, 4), dtype=np.uint8)
        for y, start, end in assigned:
            frame_array[y - min_y, start - min_x:end - min_x] = rgba[y, start:end]
        frames.append(Image.fromarray(frame_array, "RGBA"))
    return frames


def normalize_frames(
    frames: list[Image.Image],
    max_width: int,
    max_height: int,
) -> list[Image.Image]:
    boxes = []
    for frame in frames:
        alpha = frame.getchannel("A")
        boxes.append(alpha.point(lambda value: 255 if value > 12 else 0).getbbox())

    if any(box is None for box in boxes):
        raise ValueError("Generated sheet contains an empty frame")

    widest = max(box[2] - box[0] for box in boxes)
    tallest = max(box[3] - box[1] for box in boxes)
    scale = min(max_width / widest, max_height / tallest)

    normalized = []
    for frame, box in zip(frames, boxes):
        subject = frame.crop(box)
        size = (
            max(1, round(subject.width * scale)),
            max(1, round(subject.height * scale)),
        )
        subject = subject.resize(size, Image.Resampling.LANCZOS)
        cell = Image.new("RGBA", (CELL_SIZE, CELL_SIZE))
        x = (CELL_SIZE - subject.width) // 2
        y = 418 - subject.height
        cell.alpha_composite(subject, (x, y))
        normalized.append(cell)
    return normalized


def assemble(frames: list[Image.Image], cols: int, rows: int) -> Image.Image:
    sheet = Image.new("RGBA", (cols * CELL_SIZE, rows * CELL_SIZE))
    for index, frame in enumerate(frames):
        x = (index % cols) * CELL_SIZE
        y = (index // cols) * CELL_SIZE
        sheet.alpha_composite(frame, (x, y))
    return sheet


def save_sheet(character: str, filename: str, sheet: Image.Image) -> None:
    for directory in (
        GENERATED_ROOT / character.capitalize(),
        GAME_ROOT / character,
    ):
        directory.mkdir(parents=True, exist_ok=True)
        sheet.save(directory / filename, optimize=True)


def build() -> None:
    for character, actions in SPECS.items():
        raw_dir = GENERATED_ROOT / character.capitalize() / "raw"
        raw_dir.mkdir(parents=True, exist_ok=True)

        for action, spec in actions.items():
            cols, rows = spec["grid"]
            left_frames = None

            for direction in ("front", "back", "left"):
                raw_path = RAW_ROOT / spec[direction]
                shutil.copy2(raw_path, raw_dir / f"{direction}_{action}.png")
                keyed = remove_green(Image.open(raw_path))
                frames = split_frames(keyed, cols, rows)
                frames = normalize_frames(frames, *spec["fit"])
                save_sheet(
                    character,
                    f"{direction}_{action}.png",
                    assemble(frames, cols, rows),
                )
                if direction == "left":
                    left_frames = frames

            right_frames = [ImageOps.mirror(frame) for frame in left_frames]
            save_sheet(
                character,
                f"right_{action}.png",
                assemble(right_frames, cols, rows),
            )


if __name__ == "__main__":
    build()
