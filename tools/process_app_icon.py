#!/usr/bin/env python3
"""
Borderless Sleek Emerald App Icon Pipeline for Dawah v2.6.0 (`app-icon-2.jpg`).

Processes `~/dawah-tycoon/app-icon-2.jpg` (a borderless deep emerald-teal squircle
~#133931..#0e2c26 sitting on a neutral dark charcoal background ~#1d2428 with a soft
drop shadow, containing a centered ivory-white masjid + minaret + golden open-book emblem):

1. Isolate Emerald Squircle via Chroma (`G - max(R, B) >= 8`):
   Finds the largest 4-connected green-dominant region to locate the exact tight
   [x0, y0, x1, y1] bounding box of the squircle with zero charcoal/shadow bleed.
2. Web, PWA, Loading Screen & Legacy Launcher Icons (RGBA Anti-Aliased Squircle):
   Crops to [x0, y0, x1, y1] and applies a smooth 4x super-sampled rounded-squircle
   alpha mask (radius = 22% of width) + clean circular mask for `ic_launcher_round.png`.
3. Full-Bleed Play Store / F-Droid 512x512 RGB Icon (No Alpha Corners):
   Samples the squircle's top-to-bottom interior emerald gradient, extracts the central
   ivory + gold emblem via smooth color-distance alpha matting + color unmixing, and
   composites onto a full-bleed opaque 512x512 emerald gradient square.
4. Native Android Adaptive Icons (`mipmap-anydpi-v26` + `ic_launcher_foreground.png`):
   Sets `ic_launcher_background` to `#12362F` and centers the extracted transparent
   ivory + gold emblem comfortably inside the 66% adaptive safe zone across
   mdpi (108), hdpi (162), xhdpi (216), xxhdpi (324), and xxxhdpi (432).
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw

ADAPTIVE_BG_HEX = "#12362F"

MIPMAP_SPECS = {
    "mipmap-mdpi": (48, 108),
    "mipmap-hdpi": (72, 162),
    "mipmap-xhdpi": (96, 216),
    "mipmap-xxhdpi": (144, 324),
    "mipmap-xxxhdpi": (192, 432),
}


def find_source_icon(root: Path, explicit_src: str | None = None) -> Path:
    if explicit_src:
        p = Path(explicit_src).expanduser().resolve()
        if not p.is_file():
            raise FileNotFoundError(f"Explicit icon source not found: {p}")
        return p

    preferred_names = (
        "app-icon-2.jpeg",
        "app-icon-2.jpg",
        "app-icon-2.JPEG",
        "app-icon-2.JPG",
    )
    for name in preferred_names:
        cand = root / name
        if cand.is_file():
            return cand

    raise FileNotFoundError(
        f"Expected borderless emerald logo at {root / 'app-icon-2.jpg'} "
        "(upload app-icon-2.jpg to project root or pass --src <path>)."
    )


def find_largest_green_bbox(rgb: np.ndarray, chroma_thresh: int = 8) -> tuple[int, int, int, int]:
    """
    Detect the largest 4-connected emerald-teal region (covering both pure emerald
    `G - max(R, B) >= 8` and deep shaded emerald-teal `#0f2825..#19423c` where
    `G - B >= 1` and `G - R >= 18`, while rejecting neutral charcoal `#1d2428..#232e34`
    and drop shadows where `B >= G` and `G - R <= 13`) and return its tight square
    inclusive-exclusive bounding box `(x0, y0, x1, y1)`.
    """
    h, w, _ = rgb.shape
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    green_dominant = (g - np.maximum(r, b)) >= chroma_thresh
    emerald_teal = ((g - b) >= 1) & ((g - r) >= 18)
    green_mask = green_dominant | emerald_teal

    # Fast exact 4-connected component labeling via row runs + Disjoint Set Union
    parent: list[int] = []
    comp_area: list[int] = []
    comp_min_x: list[int] = []
    comp_max_x: list[int] = []
    comp_min_y: list[int] = []
    comp_max_y: list[int] = []

    def find_root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union_roots(a: int, b: int) -> int:
        ra, rb = find_root(a), find_root(b)
        if ra == rb:
            return ra
        if comp_area[ra] < comp_area[rb]:
            ra, rb = rb, ra
        parent[rb] = ra
        comp_area[ra] += comp_area[rb]
        if comp_min_x[rb] < comp_min_x[ra]:
            comp_min_x[ra] = comp_min_x[rb]
        if comp_max_x[rb] > comp_max_x[ra]:
            comp_max_x[ra] = comp_max_x[rb]
        if comp_min_y[rb] < comp_min_y[ra]:
            comp_min_y[ra] = comp_min_y[rb]
        if comp_max_y[rb] > comp_max_y[ra]:
            comp_max_y[ra] = comp_max_y[rb]
        return ra

    prev_runs: list[tuple[int, int, int]] = []
    for y in range(h):
        row = green_mask[y]
        if not row.any():
            prev_runs = []
            continue
        padded = np.empty(w + 2, dtype=np.bool_)
        padded[0] = False
        padded[1:-1] = row
        padded[-1] = False
        diffs = np.flatnonzero(padded[1:] != padded[:-1])
        starts = diffs[0::2].tolist()
        ends = diffs[1::2].tolist()

        cur_runs: list[tuple[int, int, int]] = []
        pi = 0
        plen = len(prev_runs)
        for sx, ex in zip(starts, ends):
            cid = len(parent)
            parent.append(cid)
            comp_area.append(ex - sx)
            comp_min_x.append(sx)
            comp_max_x.append(ex - 1)
            comp_min_y.append(y)
            comp_max_y.append(y)

            while pi < plen and prev_runs[pi][1] <= sx:
                pi += 1
            pj = pi
            while pj < plen and prev_runs[pj][0] < ex:
                cid = union_roots(cid, prev_runs[pj][2])
                pj += 1
            cur_runs.append((sx, ex, cid))
        prev_runs = cur_runs

    best_count = 0
    best_bbox = None
    for cid in range(len(parent)):
        if parent[cid] == cid and comp_area[cid] > best_count:
            best_count = comp_area[cid]
            best_bbox = (
                comp_min_x[cid],
                comp_min_y[cid],
                comp_max_x[cid] + 1,
                comp_max_y[cid] + 1,
            )

    if best_bbox is None or best_count < 256:
        raise RuntimeError(
            "Failed to isolate emerald squircle region (no significant green-dominant component found)."
        )

    x0, y0, x1, y1 = best_bbox
    bw = x1 - x0
    bh = y1 - y0
    # Enforce exact square crop centered on the detected squircle
    side = min(max(bw, bh), min(w, h))
    cx = (x0 + x1) / 2.0
    cy = (y0 + y1) / 2.0
    sx0 = int(round(cx - side / 2.0))
    sy0 = int(round(cy - side / 2.0))
    sx0 = max(0, min(w - side, sx0))
    sy0 = max(0, min(h - side, sy0))
    return sx0, sy0, sx0 + side, sy0 + side


def build_supersampled_squircle_mask(side: int, radius_ratio: float = 0.225, inset_px: float = 1.0) -> Image.Image:
    """
    Build a smooth 4x super-sampled rounded-rectangle / squircle alpha mask
    slightly inset (~1px) so zero charcoal border/shadow pixels remain on corners or edges.
    """
    ss = 4
    hi = side * ss
    pad = int(round(inset_px * ss))
    radius = int(round(hi * radius_ratio))
    mask_hi = Image.new("L", (hi, hi), 0)
    draw = ImageDraw.Draw(mask_hi)
    draw.rounded_rectangle(
        (pad, pad, hi - 1 - pad, hi - 1 - pad),
        radius=radius,
        fill=255,
    )
    return mask_hi.resize((side, side), Image.Resampling.LANCZOS)


def sample_interior_emerald_gradient(crop_rgb: np.ndarray) -> np.ndarray:
    """
    Fit a clean 2D bilinear emerald gradient surface `(side, side, 3)` float32 from the
    four interior emerald margin bands of the cropped squircle (left, right, top, bottom
    away from both rounded corners and the central emblem) to model both vertical and
    diagonal emerald shading without JPEG noise.
    """
    side = crop_rgb.shape[0]
    margin_mask = np.zeros((side, side), dtype=np.bool_)

    y_mid0 = max(1, int(round(side * 0.18)))
    y_mid1 = min(side - 1, int(round(side * 0.82)))
    lx0 = max(1, int(round(side * 0.07)))
    lx1 = max(lx0 + 2, int(round(side * 0.15)))
    rx0 = min(side - 3, int(round(side * 0.85)))
    rx1 = min(side - 1, int(round(side * 0.93)))
    margin_mask[y_mid0:y_mid1, lx0:lx1] = True
    margin_mask[y_mid0:y_mid1, rx0:rx1] = True

    x_mid0 = max(1, int(round(side * 0.22)))
    x_mid1 = min(side - 1, int(round(side * 0.78)))
    ty0 = max(1, int(round(side * 0.07)))
    ty1 = max(ty0 + 2, int(round(side * 0.14)))
    by0 = min(side - 3, int(round(side * 0.86)))
    by1 = min(side - 1, int(round(side * 0.93)))
    margin_mask[ty0:ty1, x_mid0:x_mid1] = True
    margin_mask[by0:by1, x_mid0:x_mid1] = True

    r = crop_rgb[:, :, 0].astype(np.int16)
    g = crop_rgb[:, :, 1].astype(np.int16)
    b = crop_rgb[:, :, 2].astype(np.int16)
    pure_emerald = ((g - b) >= 1) & ((g - r) >= 16)
    valid = margin_mask & pure_emerald
    if int(valid.sum()) < 64:
        valid = margin_mask

    ys, xs = np.nonzero(valid)
    stride = max(1, len(xs) // 8000)
    ys_s = ys[::stride].astype(np.float32) / max(1.0, float(side - 1))
    xs_s = xs[::stride].astype(np.float32) / max(1.0, float(side - 1))
    samples = crop_rgb[ys[::stride], xs[::stride], :].astype(np.float32)

    design = np.stack([xs_s, ys_s, xs_s * ys_s, np.ones_like(xs_s)], axis=1)
    coeffs, _, _, _ = np.linalg.lstsq(design, samples, rcond=None)  # (4, 3)

    grid_lin = np.linspace(0.0, 1.0, side, dtype=np.float32)
    uu, vv = np.meshgrid(grid_lin, grid_lin)
    surface = (
        uu[:, :, None] * coeffs[0][None, None, :]
        + vv[:, :, None] * coeffs[1][None, None, :]
        + (uu * vv)[:, :, None] * coeffs[2][None, None, :]
        + coeffs[3][None, None, :]
    )
    return np.clip(surface, 0.0, 255.0).astype(np.float32)


def extract_emblem_foreground_rgba(crop_rgb: np.ndarray, bg_grad: np.ndarray) -> tuple[Image.Image, tuple[int, int, int, int]]:
    """
    Extract the central ivory masjid + minaret + golden open-book emblem onto a
    transparent RGBA canvas using smooth color-distance alpha matting and color
    unmixing against the local 2D emerald background surface `bg_grad`.
    """
    side = crop_rgb.shape[0]
    fg_f = crop_rgb.astype(np.float32)
    bg_2d = bg_grad if bg_grad.ndim == 3 else np.broadcast_to(bg_grad[:, None, :], (side, side, 3))

    diff = fg_f - bg_2d
    euclid_dist = np.linalg.norm(diff, axis=2)

    # Strictly mask out the outer 4% rim & rounded squircle corners so exterior charcoal never enters emblem
    safe_mask_pil = build_supersampled_squircle_mask(side, radius_ratio=0.225, inset_px=max(4.0, side * 0.04))
    interior_weight = np.asarray(safe_mask_pil, dtype=np.float32) / 255.0

    # Smooth alpha ramp: pure emerald background residual <= ~8; ivory & gold exceed 45..220
    d_low = 16.0
    d_high = 56.0
    raw_alpha = np.clip((euclid_dist - d_low) / (d_high - d_low), 0.0, 1.0) * interior_weight

    # Unmix foreground RGB to eliminate any dark emerald fringe on anti-aliased edges
    safe_a = np.maximum(raw_alpha[:, :, None], 0.08)
    unmixed_rgb = np.clip((fg_f - (1.0 - raw_alpha[:, :, None]) * bg_2d) / safe_a, 0.0, 255.0)
    out_rgb = np.where(raw_alpha[:, :, None] > 0.01, unmixed_rgb, 0.0)

    rgba = np.zeros((side, side, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.round(out_rgb).astype(np.uint8)
    rgba[:, :, 3] = np.round(raw_alpha * 255.0).astype(np.uint8)

    # Find tight emblem bounding box where alpha >= 16
    ay, ax = np.nonzero(rgba[:, :, 3] >= 16)
    if len(ax) == 0 or len(ay) == 0:
        raise RuntimeError("Emblem matting found zero foreground pixels inside emerald squircle.")
    ebbox = (int(ax.min()), int(ay.min()), int(ax.max()) + 1, int(ay.max()) + 1)
    return Image.fromarray(rgba, mode="RGBA"), ebbox


def make_clean_squircle_icon(crop_rgb: np.ndarray, bg_grad: np.ndarray, emblem_rgba: Image.Image) -> Image.Image:
    """
    Build a pristine RGBA squircle icon (zero charcoal corner halo) by compositing the
    extracted emblem onto the clean synthesized 2D emerald gradient and applying
    the 4x supersampled 21.8% squircle alpha mask.
    """
    side = crop_rgb.shape[0]
    grad_2d = (
        np.round(bg_grad).astype(np.uint8)
        if bg_grad.ndim == 3
        else np.broadcast_to(np.round(bg_grad).astype(np.uint8)[:, None, :], (side, side, 3)).copy()
    )
    full_bleed = Image.fromarray(grad_2d, mode="RGB").convert("RGBA")
    full_bleed.alpha_composite(emblem_rgba, (0, 0))

    mask = build_supersampled_squircle_mask(side, radius_ratio=0.218, inset_px=0.5)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(full_bleed, (0, 0), mask)
    return out


def make_full_bleed_store_rgb(bg_grad: np.ndarray, emblem_rgba: Image.Image, size: int = 512) -> Image.Image:
    """
    Synthesize an opaque full-bleed 512x512 RGB emerald gradient square matching the
    squircle's interior tones and composite the central ivory + gold emblem.
    """
    src_side = emblem_rgba.size[0]
    grad_2d = (
        np.round(bg_grad).astype(np.uint8)
        if bg_grad.ndim == 3
        else np.broadcast_to(np.round(bg_grad).astype(np.uint8)[:, None, :], (src_side, src_side, 3)).copy()
    )
    base = Image.fromarray(grad_2d, mode="RGB").convert("RGBA")
    base.alpha_composite(emblem_rgba, (0, 0))
    return base.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")


def make_round_legacy_icon(full_bleed_rgb: Image.Image, size: int) -> Image.Image:
    """
    Apply a 4x supersampled circular alpha mask directly onto the full-bleed emerald + emblem
    square for crisp borderless `ic_launcher_round.png`.
    """
    ss = size * 4
    disc = full_bleed_rgb.convert("RGBA").resize((ss, ss), Image.Resampling.LANCZOS)
    mask = Image.new("L", (ss, ss), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, ss - 1, ss - 1), fill=255)
    out = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    out.paste(disc, (0, 0), mask)
    return out.resize((size, size), Image.Resampling.LANCZOS)


def make_adaptive_foreground(
    emblem_rgba: Image.Image,
    emblem_bbox: tuple[int, int, int, int],
    fg_size: int,
    safe_zone_target_ratio: float = 0.54,
) -> Image.Image:
    """
    Center the extracted transparent ivory masjid + gold book emblem comfortably inside
    Android's 66% adaptive icon safe zone (fitting max dimension to ~54% of the 108dp canvas
    so no dome finial, minaret tip, or book corner ever touches the 66% mask boundary).
    """
    ex0, ey0, ex1, ey1 = emblem_bbox
    tight = emblem_rgba.crop((ex0, ey0, ex1, ey1))
    tw, th = tight.size
    max_dim = max(1, max(tw, th))
    target_px = max(1, int(round(fg_size * safe_zone_target_ratio)))
    scale = target_px / float(max_dim)
    nw = max(1, int(round(tw * scale)))
    nh = max(1, int(round(th * scale)))

    resized = tight.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (fg_size, fg_size), (0, 0, 0, 0))
    ox = (fg_size - nw) // 2
    oy = (fg_size - nh) // 2
    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def process_icon_pipeline(src_path: Path, out_root: Path) -> dict:
    img = Image.open(src_path).convert("RGB")
    rgb = np.asarray(img, dtype=np.uint8)
    x0, y0, x1, y1 = find_largest_green_bbox(rgb, chroma_thresh=8)
    crop_rgb = rgb[y0:y1, x0:x1, :]
    side = crop_rgb.shape[0]

    bg_grad = sample_interior_emerald_gradient(crop_rgb)
    emblem_rgba, emblem_bbox = extract_emblem_foreground_rgba(crop_rgb, bg_grad)
    squircle_rgba = make_clean_squircle_icon(crop_rgb, bg_grad, emblem_rgba)
    store_rgb = make_full_bleed_store_rgb(bg_grad, emblem_rgba, size=512)

    mid_sample = bg_grad[side // 2, side // 2] if bg_grad.ndim == 3 else bg_grad[side // 2]
    mid_rgb = tuple(int(round(v)) for v in mid_sample)
    print(
        f"Segmented emerald squircle from {src_path.name}: bbox=[{x0},{y0},{x1},{y1}] ({side}x{side}), "
        f"mid-emerald=#{mid_rgb[0]:02X}{mid_rgb[1]:02X}{mid_rgb[2]:02X}, emblem_bbox={emblem_bbox}"
    )

    # 1. Web & PWA RGBA squircle icons + multi-size favicon.ico
    web_targets = [
        (out_root / "www" / "assets" / "app-icon.png", 512),
        (out_root / "www" / "assets" / "icon-512.png", 512),
        (out_root / "www" / "assets" / "icon-192.png", 192),
        (out_root / "www" / "favicon.png", 64),
    ]
    for path, sz in web_targets:
        path.parent.mkdir(parents=True, exist_ok=True)
        resized = squircle_rgba.resize((sz, sz), Image.Resampling.LANCZOS)
        resized.save(path, format="PNG", optimize=True)
        print(f"Wrote {path.relative_to(out_root)} ({sz}x{sz} RGBA squircle)")

    ico_path = out_root / "www" / "favicon.ico"
    ico_base = squircle_rgba.resize((256, 256), Image.Resampling.LANCZOS)
    ico_base.save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64)],
    )
    print(f"Wrote {ico_path.relative_to(out_root)} (16/32/48/64 ICO)")

    # 2. Full-bleed 512x512 RGB Play Store & F-Droid icons (no alpha corners)
    for locale in ("en-US", "bn-BD"):
        sp = out_root / "fastlane" / "metadata" / "android" / locale / "images" / "icon.png"
        sp.parent.mkdir(parents=True, exist_ok=True)
        store_rgb.save(sp, format="PNG", optimize=True)
        print(f"Wrote {sp.relative_to(out_root)} (512x512 full-bleed RGB)")

    # 3. Legacy Android launcher icons + Adaptive foregrounds + #12362F background XML
    res_dir = out_root / "android" / "app" / "src" / "main" / "res"
    for folder, (icon_px, fg_px) in MIPMAP_SPECS.items():
        tdir = res_dir / folder
        tdir.mkdir(parents=True, exist_ok=True)

        ic_legacy = squircle_rgba.resize((icon_px, icon_px), Image.Resampling.LANCZOS)
        ic_round = make_round_legacy_icon(store_rgb, icon_px)
        ic_fg = make_adaptive_foreground(emblem_rgba, emblem_bbox, fg_px)

        ic_legacy.save(tdir / "ic_launcher.png", format="PNG", optimize=True)
        ic_round.save(tdir / "ic_launcher_round.png", format="PNG", optimize=True)
        ic_fg.save(tdir / "ic_launcher_foreground.png", format="PNG", optimize=True)
        print(
            f"Wrote {folder}: ic_launcher={icon_px}x{icon_px}, "
            f"ic_launcher_round={icon_px}x{icon_px}, ic_launcher_foreground={fg_px}x{fg_px}"
        )

    bg_xml = res_dir / "values" / "ic_launcher_background.xml"
    bg_xml.parent.mkdir(parents=True, exist_ok=True)
    bg_xml.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        f'    <color name="ic_launcher_background">{ADAPTIVE_BG_HEX}</color>\n'
        "</resources>\n",
        encoding="utf-8",
    )
    print(f"Updated {bg_xml.relative_to(out_root)} -> {ADAPTIVE_BG_HEX}")

    bg_drawable_xml = res_dir / "drawable" / "ic_launcher_background.xml"
    if bg_drawable_xml.parent.is_dir():
        bg_drawable_xml.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:width="108dp"\n'
            '    android:height="108dp"\n'
            '    android:viewportWidth="108"\n'
            '    android:viewportHeight="108">\n'
            '    <path\n'
            f'        android:fillColor="{ADAPTIVE_BG_HEX}"\n'
            '        android:pathData="M0,0h108v108h-108z" />\n'
            "</vector>\n",
            encoding="utf-8",
        )
        print(f"Updated {bg_drawable_xml.relative_to(out_root)} -> {ADAPTIVE_BG_HEX}")

    anydpi_dir = res_dir / "mipmap-anydpi-v26"
    anydpi_dir.mkdir(parents=True, exist_ok=True)
    adaptive_xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background"/>\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        "</adaptive-icon>\n"
    )
    (anydpi_dir / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
    (anydpi_dir / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")
    print("Verified mipmap-anydpi-v26/ic_launcher.xml & ic_launcher_round.xml")

    return {
        "bbox": (x0, y0, x1, y1),
        "emblem_bbox": emblem_bbox,
        "adaptive_bg": ADAPTIVE_BG_HEX,
    }


def run_self_test() -> None:
    """
    Synthesize a realistic 1024x1024 test image matching `app-icon-2.jpg`
    (neutral #1d2428 charcoal outer canvas + soft dark drop shadow + borderless
    #133931..#0e2c26 emerald squircle + centered ivory masjid/minaret + golden book)
    and verify every generated asset in an isolated temp folder.
    """
    with tempfile.TemporaryDirectory(prefix="dawah_icon_test_") as tmp:
        tmp_dir = Path(tmp)
        W = 1024
        # Outer neutral charcoal #1d2428
        canvas = np.zeros((W, W, 3), dtype=np.uint8)
        canvas[:, :] = (0x1D, 0x24, 0x28)

        # Soft neutral dark drop shadow around squircle [140..896]
        pil_img = Image.fromarray(canvas, mode="RGB").convert("RGBA")
        shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
        sdraw = ImageDraw.Draw(shadow)
        sdraw.rounded_rectangle((146, 158, 882, 898), radius=165, fill=(10, 13, 15, 160))
        pil_img.alpha_composite(shadow)

        # Borderless emerald squircle [152..872] (#133931 top -> #0e2c26 bottom)
        sq_side = 720
        yy = np.linspace(0.0, 1.0, sq_side, dtype=np.float32)[:, None]
        top_c = np.array([0x13, 0x39, 0x31], dtype=np.float32)
        bot_c = np.array([0x0E, 0x2C, 0x26], dtype=np.float32)
        em_grad = np.round((1.0 - yy) * top_c + yy * bot_c).astype(np.uint8)
        em_sq = np.broadcast_to(em_grad[:, None, :], (sq_side, sq_side, 3)).copy()
        em_pil = Image.fromarray(em_sq, mode="RGB").convert("RGBA")

        # Draw ivory masjid dome + minaret + golden open book inside [180..540] of squircle
        edraw = ImageDraw.Draw(em_pil)
        edraw.pieslice((230, 210, 490, 450), start=180, end=360, fill=(246, 240, 226, 255))
        edraw.rectangle((220, 325, 500, 445), fill=(246, 240, 226, 255))
        edraw.rectangle((495, 175, 535, 445), fill=(246, 240, 226, 255))
        edraw.polygon([(220, 505), (360, 535), (360, 460), (220, 435)], fill=(244, 197, 83, 255))
        edraw.polygon([(500, 505), (360, 535), (360, 460), (500, 435)], fill=(244, 197, 83, 255))

        sq_mask = build_supersampled_squircle_mask(sq_side, radius_ratio=0.22, inset_px=0.0)
        sq_rgba = Image.new("RGBA", (sq_side, sq_side), (0, 0, 0, 0))
        sq_rgba.paste(em_pil, (0, 0), sq_mask)
        pil_img.alpha_composite(sq_rgba, (152, 152))

        synth_jpg = tmp_dir / "app-icon-2.jpg"
        pil_img.convert("RGB").save(synth_jpg, format="JPEG", quality=95)

        res = process_icon_pipeline(synth_jpg, tmp_dir)
        bx0, by0, bx1, by1 = res["bbox"]
        assert abs(bx0 - 152) <= 3 and abs(by0 - 152) <= 3, f"Unexpected bbox start: {res['bbox']}"
        assert abs((bx1 - bx0) - 720) <= 6, f"Unexpected bbox size: {res['bbox']}"

        web_icon = Image.open(tmp_dir / "www/assets/app-icon.png")
        assert web_icon.size == (512, 512) and web_icon.mode == "RGBA"
        # Exterior corners must be 100% transparent (alpha == 0)
        for cx, cy in ((0, 0), (511, 0), (0, 511), (511, 511)):
            assert web_icon.getpixel((cx, cy))[3] == 0, f"Corner {(cx, cy)} not transparent"

        store_icon = Image.open(tmp_dir / "fastlane/metadata/android/en-US/images/icon.png")
        assert store_icon.size == (512, 512) and store_icon.mode == "RGB"
        # Full-bleed corners must be rich emerald-teal (G > B > R, G - R >= 24), zero charcoal!
        for cx, cy in ((2, 2), (509, 2), (2, 509), (509, 509)):
            r, g, b = store_icon.getpixel((cx, cy))
            assert g - r >= 24 and g >= b + 4, f"Store icon corner {(cx, cy)} is not full-bleed emerald: {(r, g, b)}"

        fg_xxxhdpi = Image.open(tmp_dir / "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png")
        assert fg_xxxhdpi.size == (432, 432) and fg_xxxhdpi.mode == "RGBA"
        fg_arr = np.asarray(fg_xxxhdpi)
        ay, ax = np.nonzero(fg_arr[:, :, 3] > 8)
        # Safe zone check: 66% central zone of 432 is [73..359]
        assert ax.min() >= 73 and ax.max() <= 359, f"Adaptive X outside 66% safe zone: {ax.min()}..{ax.max()}"
        assert ay.min() >= 73 and ay.max() <= 359, f"Adaptive Y outside 66% safe zone: {ay.min()}..{ay.max()}"

        bg_xml_txt = (tmp_dir / "android/app/src/main/res/values/ic_launcher_background.xml").read_text()
        assert "#12362F" in bg_xml_txt
        print("SELF-TEST PASSED: Squircle chroma segmentation, 4x squircle mask, full-bleed 512x512 store RGB, and #12362F 66%-safe adaptive icons verified!")


def main() -> int:
    parser = argparse.ArgumentParser(description="Process Dawah v2.6.0 borderless emerald app icon.")
    parser.add_argument("--src", "--input", dest="src", type=str, default=None, help="Explicit path to app-icon-2.jpeg / app-icon-2.jpg")
    parser.add_argument("--self-test", action="store_true", help="Run synthetic borderless emerald self-test")
    args = parser.parse_args()

    if args.self_test:
        run_self_test()
        return 0

    root = Path(__file__).resolve().parent.parent
    src = find_source_icon(root, args.src)
    process_icon_pipeline(src, root)
    return 0


if __name__ == "__main__":
    sys.exit(main())
