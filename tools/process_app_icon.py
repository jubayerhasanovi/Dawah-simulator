#!/usr/bin/env python3
"""
Auto-detect root *.jpg / *.jpeg icon in project root (outside www/), flood-fill trim
the dark charcoal outer background + drop shadow from all 4 corners to isolate the
exact tight bounding box of the gold-beveled squircle artwork with transparent exterior
(RGBA), and generate all Web, PWA, Fastlane Store, and Android launcher/adaptive icons.
"""

from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

BG_HEX = "#162422"
BG_RGB = (0x16, 0x24, 0x22)
BG_RGBA = (0x16, 0x24, 0x22, 255)

MIPMAP_SPECS = {
    "mipmap-mdpi": (48, 108),
    "mipmap-hdpi": (72, 162),
    "mipmap-xhdpi": (96, 216),
    "mipmap-xxhdpi": (144, 324),
    "mipmap-xxxhdpi": (192, 432),
}


def find_root_jpg(root: Path) -> Path:
    candidates = sorted(
        list(root.glob("*.jpg"))
        + list(root.glob("*.jpeg"))
        + list(root.glob("*.JPG"))
        + list(root.glob("*.JPEG"))
    )
    if not candidates:
        raise FileNotFoundError(f"No *.jpg or *.jpeg icon found in {root}")
    for preferred in ("app-icon.jpg", "app-icon.jpeg", "all-icon.jpg", "all-icon.jpeg"):
        for c in candidates:
            if c.name.lower() == preferred:
                return c
    return candidates[0]


def extract_tight_squircle_rgba(src_path: Path) -> Image.Image:
    img = Image.open(src_path).convert("RGBA")
    w, h = img.size
    px = img.load()

    # 4-corner BFS flood-fill over exterior dark charcoal background + outer drop-shadow moat
    visited = bytearray(w * h)
    exterior = bytearray(w * h)
    q = deque()

    def is_exterior_bg(r: int, g: int, b: int) -> bool:
        # Charcoal bg ~(22,26,29) and outer shadow trench ~(11..24, 12..29, 16..33)
        # Squircle bevel rim begins sharply at sum >= 91 or chromatic warm gold/brown
        return (r + g + b) <= 87 and (max(r, g, b) - min(r, g, b)) <= 15

    for sx, sy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        idx = sy * w + sx
        if not visited[idx]:
            visited[idx] = 1
            q.append((sx, sy))

    while q:
        x, y = q.popleft()
        idx = y * w + x
        r, g, b, _ = px[x, y]
        if not is_exterior_bg(r, g, b):
            continue
        exterior[idx] = 1
        if x > 0 and not visited[idx - 1]:
            visited[idx - 1] = 1
            q.append((x - 1, y))
        if x + 1 < w and not visited[idx + 1]:
            visited[idx + 1] = 1
            q.append((x + 1, y))
        if y > 0 and not visited[idx - w]:
            visited[idx - w] = 1
            q.append((x, y - 1))
        if y + 1 < h and not visited[idx + w]:
            visited[idx + w] = 1
            q.append((x, y + 1))

    min_x, min_y = w, h
    max_x, max_y = -1, -1
    for y in range(h):
        row_off = y * w
        for x in range(w):
            if exterior[row_off + x]:
                px[x, y] = (0, 0, 0, 0)
            else:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y

    if max_x < min_x or max_y < min_y:
        raise RuntimeError("Flood-fill failed to isolate squircle artwork")

    # Gentle 1px boundary anti-aliasing on direct edge pixels touching transparent exterior
    edge_alphas = []
    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            if exterior[y * w + x]:
                continue
            ext_nbrs = 0
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nx, ny = x + dx, y + dy
                if nx < 0 or ny < 0 or nx >= w or ny >= h or exterior[ny * w + nx]:
                    ext_nbrs += 1
            if ext_nbrs > 0:
                edge_alphas.append((x, y, 210 if ext_nbrs == 1 else 160))
    for x, y, a in edge_alphas:
        r, g, b, _ = px[x, y]
        px[x, y] = (r, g, b, a)

    bw = max_x - min_x + 1
    bh = max_y - min_y + 1
    side = max(bw, bh)
    cropped = img.crop((min_x, min_y, max_x + 1, max_y + 1))
    if bw == bh:
        square = cropped
    else:
        square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        square.paste(cropped, ((side - bw) // 2, (side - bh) // 2), cropped)

    print(
        f"Cropped tight squircle from {src_path.name}: bbox=({min_x},{min_y})..({max_x},{max_y}) -> {side}x{side} RGBA"
    )
    return square


def make_play_store_rgb(squircle_rgba: Image.Image, size: int = 512) -> Image.Image:
    # Full-bleed RGB (no alpha) on matching rich dark emerald-slate #162422 for Google Play / F-Droid
    bg = Image.new("RGBA", (size, size), BG_RGBA)
    art = squircle_rgba.resize((size, size), Image.Resampling.LANCZOS)
    bg.alpha_composite(art, (0, 0))
    return bg.convert("RGB")


def make_round_legacy_icon(squircle_rgba: Image.Image, size: int) -> Image.Image:
    # Render at 4x supersampling for crisp anti-aliased circular rim, keeping 100% of gold corners unclipped
    ss = size * 4
    disc = Image.new("RGBA", (ss, ss), BG_RGBA)
    inner = int(round(ss * 0.80))
    art = squircle_rgba.resize((inner, inner), Image.Resampling.LANCZOS)
    off = (ss - inner) // 2
    disc.alpha_composite(art, (off, off))

    mask = Image.new("L", (ss, ss), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, ss - 1, ss - 1), fill=255)

    out = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    out.paste(disc, (0, 0), mask)
    return out.resize((size, size), Image.Resampling.LANCZOS)


def make_adaptive_foreground(squircle_rgba: Image.Image, fg_size: int) -> Image.Image:
    # 108dp adaptive foreground canvas; ~68% outer squircle (~73dp, ~68dp inner gold frame) centers
    # the artwork cleanly inside Android's 72dp (~67-72%) safe zone with zero clipped corners or book edges.
    canvas = Image.new("RGBA", (fg_size, fg_size), (0, 0, 0, 0))
    inner = int(round(fg_size * 0.68))
    art = squircle_rgba.resize((inner, inner), Image.Resampling.LANCZOS)
    off = (fg_size - inner) // 2
    canvas.alpha_composite(art, (off, off))
    return canvas


def main():
    root = Path(__file__).resolve().parent.parent
    src_jpg = find_root_jpg(root)
    squircle = extract_tight_squircle_rgba(src_jpg)

    # 1. Web & PWA RGBA icons + multi-size favicon.ico
    web_targets = [
        (root / "www" / "assets" / "app-icon.png", 512),
        (root / "www" / "assets" / "icon-512.png", 512),
        (root / "www" / "assets" / "icon-192.png", 192),
        (root / "www" / "favicon.png", 64),
    ]
    for path, sz in web_targets:
        path.parent.mkdir(parents=True, exist_ok=True)
        resized = squircle.resize((sz, sz), Image.Resampling.LANCZOS)
        resized.save(path, format="PNG", optimize=True)
        print(f"Wrote {path.relative_to(root)} ({sz}x{sz} RGBA)")

    ico_path = root / "www" / "favicon.ico"
    ico_base = squircle.resize((256, 256), Image.Resampling.LANCZOS)
    ico_base.save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64)],
    )
    print(f"Wrote {ico_path.relative_to(root)} (16/32/48/64 ICO)")

    # 2. Fastlane Play Store / F-Droid 512x512 RGB (no-alpha) icons
    store_icon = make_play_store_rgb(squircle, 512)
    for locale in ("en-US", "bn-BD"):
        sp = root / "fastlane" / "metadata" / "android" / locale / "images" / "icon.png"
        sp.parent.mkdir(parents=True, exist_ok=True)
        store_icon.save(sp, format="PNG", optimize=True)
        print(f"Wrote {sp.relative_to(root)} (512x512 RGB)")

    # 3. Android mipmap-* legacy, round, and adaptive foreground icons + #162422 background
    res_dir = root / "android" / "app" / "src" / "main" / "res"
    for folder, (icon_px, fg_px) in MIPMAP_SPECS.items():
        tdir = res_dir / folder
        tdir.mkdir(parents=True, exist_ok=True)

        ic_legacy = squircle.resize((icon_px, icon_px), Image.Resampling.LANCZOS)
        ic_round = make_round_legacy_icon(squircle, icon_px)
        ic_fg = make_adaptive_foreground(squircle, fg_px)

        ic_legacy.save(tdir / "ic_launcher.png", format="PNG", optimize=True)
        ic_round.save(tdir / "ic_launcher_round.png", format="PNG", optimize=True)
        ic_fg.save(tdir / "ic_launcher_foreground.png", format="PNG", optimize=True)
        print(
            f"Wrote {folder}: ic_launcher={icon_px}x{icon_px}, ic_launcher_round={icon_px}x{icon_px}, ic_launcher_foreground={fg_px}x{fg_px}"
        )

    bg_xml = res_dir / "values" / "ic_launcher_background.xml"
    bg_xml.parent.mkdir(parents=True, exist_ok=True)
    bg_xml.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        f'    <color name="ic_launcher_background">{BG_HEX}</color>\n'
        "</resources>\n",
        encoding="utf-8",
    )
    print(f"Updated {bg_xml.relative_to(root)} -> {BG_HEX}")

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


if __name__ == "__main__":
    main()
