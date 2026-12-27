"""
Build the complete 岩居 (Folio) icon suite from a flat cinnabar-red + white
calligraphy source image (output from image-generator).

Features:
- Extracts clean anti-aliased white calligraphy alpha mask from the source red bg
- Applies Xiaomi MIUI/HyperOS-style continuous-curvature squircle (superellipse n=4.6)
- Adds subtle cinnabar radial gradient (#C22D32 -> #9E1D22) inspired by 西窗烛
- Exports all Expo / Android Adaptive / Monochrome / Web favicon / Docs icon assets

Usage:
    python scripts/build-icons.py <path-to-source-image>
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent


def make_squircle_mask(size: int, n: float = 4.6, pad_ratio: float = 0.0, ss: int = 4) -> Image.Image:
    """Create a smooth superellipse mask (Xiaomi-style rounded square) with supersampling."""
    s = size * ss
    coords = np.linspace(-1.0, 1.0, s, dtype=np.float32)
    yy, xx = np.meshgrid(coords, coords, indexing="ij")
    half = 1.0 - pad_ratio * 2.0
    dist = (np.abs(xx / half) ** n + np.abs(yy / half) ** n) ** (1.0 / n)
    # Soft 1-pixel anti-alias transition around dist = 1.0
    edge = 2.0 / s
    alpha = np.clip((1.0 - dist) / edge + 0.5, 0.0, 1.0)
    mask_hi = Image.fromarray((alpha * 255.0).astype(np.uint8), mode="L")
    return mask_hi.resize((size, size), Image.Resampling.LANCZOS)


def make_cinnabar_bg(size: int) -> Image.Image:
    """Subtle Chinese cinnabar radial gradient (#C22D32 center -> #9E1D22 corners)."""
    coords = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    yy, xx = np.meshgrid(coords, coords, indexing="ij")
    r = np.clip(np.sqrt(xx * xx + (yy + 0.12) ** 2) / 1.38, 0.0, 1.0)
    # Smooth curve
    t = r * r * (3.0 - 2.0 * r)
    c_center = np.array([0xC2, 0x2D, 0x32], dtype=np.float32)
    c_edge = np.array([0x9E, 0x1D, 0x22], dtype=np.float32)
    rgb = c_center * (1.0 - t[..., None]) + c_edge * t[..., None]
    rgba = np.concatenate(
        [np.clip(rgb, 0, 255).astype(np.uint8), np.full((size, size, 1), 255, dtype=np.uint8)],
        axis=-1,
    )
    return Image.fromarray(rgba, mode="RGBA")


def extract_glyph_alpha(src_path: Path) -> Image.Image:
    """Extract white calligraphy glyph as a tightly-cropped anti-aliased alpha mask."""
    im = Image.open(src_path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32)

    # Sample corner average as true background red
    h, w, _ = arr.shape
    c = max(8, min(h, w) // 20)
    corners = np.concatenate(
        [
            arr[:c, :c].reshape(-1, 3),
            arr[:c, -c:].reshape(-1, 3),
            arr[-c:, :c].reshape(-1, 3),
            arr[-c:, -c:].reshape(-1, 3),
        ],
        axis=0,
    )
    bg = np.median(corners, axis=0)
    white = np.array([255.0, 255.0, 255.0], dtype=np.float32)

    # Project each pixel onto bg -> white vector (handles anti-aliased brush edges cleanly)
    v = white - bg
    denom = float(np.dot(v, v)) + 1e-6
    proj = np.sum((arr - bg) * v, axis=-1) / denom
    # Suppress tiny red-bg compression noise and keep crisp white core
    alpha = np.clip((proj - 0.14) / 0.72, 0.0, 1.0)

    # Tight bounding box around the character
    ys, xs = np.where(alpha > 0.08)
    if len(xs) == 0 or len(ys) == 0:
        raise RuntimeError(f"Could not detect white calligraphy glyph in {src_path}")
    pad = max(4, int(min(h, w) * 0.01))
    x0, x1 = max(0, int(xs.min()) - pad), min(w, int(xs.max()) + pad + 1)
    y0, y1 = max(0, int(ys.min()) - pad), min(h, int(ys.max()) + pad + 1)
    crop = (alpha[y0:y1, x0:x1] * 255.0).astype(np.uint8)
    return Image.fromarray(crop, mode="L")


def place_glyph_centered(canvas_size: int, glyph_alpha: Image.Image, target_frac: float, y_offset_frac: float = 0.0) -> Image.Image:
    """Place white glyph centered inside an RGBA transparent canvas."""
    gw, gh = glyph_alpha.size
    max_dim = int(canvas_size * target_frac)
    scale = max_dim / max(gw, gh)
    nw, nh = max(1, int(round(gw * scale))), max(1, int(round(gh * scale)))
    resized = glyph_alpha.resize((nw, nh), Image.Resampling.LANCZOS)

    layer = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    white_patch = Image.new("RGBA", (nw, nh), (255, 255, 255, 255))
    white_patch.putalpha(resized)
    px = (canvas_size - nw) // 2
    py = (canvas_size - nh) // 2 + int(round(canvas_size * y_offset_frac))
    layer.alpha_composite(white_patch, (px, py))
    return layer


def build_rounded_icon(size: int, glyph_alpha: Image.Image, target_frac: float = 0.56) -> Image.Image:
    bg = make_cinnabar_bg(size)
    fg = place_glyph_centered(size, glyph_alpha, target_frac=target_frac, y_offset_frac=-0.01)
    bg.alpha_composite(fg)
    mask = make_squircle_mask(size, n=4.6)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(bg, (0, 0), mask)
    return out


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/build-icons.py <source-image-path>", file=sys.stderr)
        sys.exit(1)

    src = Path(sys.argv[1])
    if not src.exists():
        print(f"Source image not found: {src}", file=sys.stderr)
        sys.exit(1)

    glyph_alpha = extract_glyph_alpha(src)
    print(f"Extracted glyph alpha mask: {glyph_alpha.size}")

    assets_dir = ROOT / "assets"
    docs_assets_dir = ROOT / "docs" / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)
    docs_assets_dir.mkdir(parents=True, exist_ok=True)

    # 1. Main app icon & splash icon (1024x1024 Xiaomi squircle)
    icon_1024 = build_rounded_icon(1024, glyph_alpha, target_frac=0.58)
    icon_1024.save(assets_dir / "icon.png", format="PNG")
    icon_1024.save(assets_dir / "splash-icon.png", format="PNG")

    # 2. Android adaptive background (512x512 full-bleed cinnabar gradient)
    make_cinnabar_bg(512).save(assets_dir / "android-icon-background.png", format="PNG")

    # 3. Android adaptive foreground (512x512 transparent, safe-zone 50% glyph)
    place_glyph_centered(512, glyph_alpha, target_frac=0.46, y_offset_frac=-0.01).save(
        assets_dir / "android-icon-foreground.png", format="PNG"
    )

    # 4. Android monochrome themed icon (432x432 transparent)
    place_glyph_centered(432, glyph_alpha, target_frac=0.46, y_offset_frac=-0.01).save(
        assets_dir / "android-icon-monochrome.png", format="PNG"
    )

    # 5. Web favicon (48x48 Xiaomi squircle)
    build_rounded_icon(48, glyph_alpha, target_frac=0.62).save(assets_dir / "favicon.png", format="PNG")

    # 6. Docs showcase icon (512x512 Xiaomi squircle)
    build_rounded_icon(512, glyph_alpha, target_frac=0.58).save(docs_assets_dir / "icon-yanju.png", format="PNG")

    print("Saved all 7 icon assets:")
    for p in [
        assets_dir / "icon.png",
        assets_dir / "splash-icon.png",
        assets_dir / "android-icon-background.png",
        assets_dir / "android-icon-foreground.png",
        assets_dir / "android-icon-monochrome.png",
        assets_dir / "favicon.png",
        docs_assets_dir / "icon-yanju.png",
    ]:
        print(f"  {p.relative_to(ROOT)} ({p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
