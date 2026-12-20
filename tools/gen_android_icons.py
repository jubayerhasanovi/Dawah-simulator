#!/usr/bin/env python3
"""
Populate Android mipmap-* launcher icons (ic_launcher.png, ic_launcher_round.png,
ic_launcher_foreground.png) from our tasweer-free pixel-art emerald masjid dome icon
(www/assets/icon-512.png) using crisp nearest-neighbor / pixel-clean scaling via Pillow.
"""

from pathlib import Path
from PIL import Image, ImageDraw

# Standard Android launcher icon dimensions by density bucket:
#  - launcher / round: 48 (mdpi), 72 (hdpi), 96 (xhdpi), 144 (xxhdpi), 192 (xxxhdpi)
#  - adaptive foreground (108dp canvas with 72dp inner safe zone): 108, 162, 216, 324, 432
MIPMAP_SPECS = {
    "mipmap-mdpi": (48, 108),
    "mipmap-hdpi": (72, 162),
    "mipmap-xhdpi": (96, 216),
    "mipmap-xxhdpi": (144, 324),
    "mipmap-xxxhdpi": (192, 432),
}


def make_round_icon(square_img: Image.Image) -> Image.Image:
    size = square_img.width
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(square_img, (0, 0), mask)
    return out


def make_adaptive_foreground(src_img: Image.Image, fg_size: int) -> Image.Image:
    # Adaptive icon foreground is 108dp with inner 66-72dp safe zone (~64% of canvas)
    canvas = Image.new("RGBA", (fg_size, fg_size), (22, 32, 38, 0))
    inner = int(round(fg_size * 0.64))
    art = src_img.resize((inner, inner), Image.Resampling.NEAREST)
    offset = (fg_size - inner) // 2
    canvas.paste(art, (offset, offset))
    return canvas


def main():
    root = Path(__file__).resolve().parent.parent
    src_path = root / "www" / "assets" / "icon-512.png"
    res_dir = root / "android" / "app" / "src" / "main" / "res"

    if not src_path.exists():
        raise FileNotFoundError(f"Missing source icon: {src_path}")
    if not res_dir.exists():
        raise FileNotFoundError(f"Missing Android res directory: {res_dir}")

    src = Image.open(src_path).convert("RGBA")

    for folder, (icon_px, fg_px) in MIPMAP_SPECS.items():
        target_dir = res_dir / folder
        target_dir.mkdir(parents=True, exist_ok=True)

        launcher = src.resize((icon_px, icon_px), Image.Resampling.NEAREST)
        launcher_round = make_round_icon(launcher)
        foreground = make_adaptive_foreground(src, fg_px)

        launcher.save(target_dir / "ic_launcher.png", format="PNG", optimize=True)
        launcher_round.save(target_dir / "ic_launcher_round.png", format="PNG", optimize=True)
        foreground.save(target_dir / "ic_launcher_foreground.png", format="PNG", optimize=True)
        print(
            f"Updated {folder}: ic_launcher ({icon_px}px), ic_launcher_round ({icon_px}px), "
            f"ic_launcher_foreground ({fg_px}px)"
        )

    # Set adaptive icon background color to matching deep slate (#162026) if ic_launcher_background.xml exists
    bg_xml = res_dir / "values" / "ic_launcher_background.xml"
    if bg_xml.exists():
        bg_xml.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<resources>\n'
            '    <color name="ic_launcher_background">#162026</color>\n'
            '</resources>\n',
            encoding="utf-8",
        )
        print("Updated values/ic_launcher_background.xml -> #162026")


if __name__ == "__main__":
    main()
