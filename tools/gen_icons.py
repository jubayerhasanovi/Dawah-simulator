#!/usr/bin/env python3
"""
Generate crisp 16-bit pixel-art PWA & favicon icons for Islamic Community & Dawah Tycoon.
Depicts an architectural emerald masjid dome, sandstone minarets, and golden crescent
on a deep slate-and-sandstone geometric tile.
STRICTLY ZERO TASWEER (no living beings, faces, eyes, silhouettes, or animals).

Outputs:
  - www/favicon.png          (64x64,   1x base pixel grid)
  - www/assets/icon-192.png  (192x192, 3x nearest-neighbor integer scale)
  - www/assets/icon-512.png  (512x512, 8x nearest-neighbor integer scale)
"""

from pathlib import Path
from PIL import Image

# Cohesive 16-bit retro palette matching GDD & sprite strips
PALETTE = {
    "slate_deep": (16, 25, 38, 255),       # #101926
    "slate_bg": (22, 32, 38, 255),         # #162026
    "slate_mid": (30, 44, 58, 255),        # #1e2c3a
    "emerald_dark": (11, 59, 44, 255),     # #0b3b2c
    "emerald_theme": (27, 94, 74, 255),    # #1b5e4a
    "emerald_mid": (36, 148, 108, 255),    # #24946c
    "emerald_bright": (68, 184, 138, 255), # #44b88a
    "sand_light": (242, 228, 201, 255),    # #f2e4c9
    "sand_mid": (213, 190, 149, 255),      # #d5be95
    "sand_dark": (158, 130, 89, 255),      # #9e8259
    "sand_shadow": (112, 89, 58, 255),     # #70593a
    "gold_bright": (255, 218, 112, 255),   # #ffda70
    "gold_mid": (244, 197, 83, 255),       # #f4c553
    "gold_dark": (184, 131, 33, 255),      # #b88321
}


def put_rect(px, x1, y1, x2, y2, color):
    for y in range(max(0, y1), min(64, y2 + 1)):
        for x in range(max(0, x1), min(64, x2 + 1)):
            px[x, y] = color


def draw_base_64() -> Image.Image:
    img = Image.new("RGBA", (64, 64), PALETTE["slate_bg"])
    px = img.load()

    # 1. Outer deep slate & bevelled sandstone/gold architectural frame
    put_rect(px, 0, 0, 63, 63, PALETTE["slate_deep"])
    put_rect(px, 2, 2, 61, 61, PALETTE["gold_dark"])
    put_rect(px, 3, 3, 60, 60, PALETTE["gold_mid"])
    put_rect(px, 4, 4, 59, 59, PALETTE["sand_dark"])
    put_rect(px, 5, 5, 58, 58, PALETTE["slate_bg"])

    # Subtle 16-bit night sky gradient + geometric corner stars (strictly 4-pixel diamonds)
    for y in range(6, 46):
        row_col = PALETTE["slate_deep"] if y < 20 else (
            PALETTE["slate_bg"] if y < 34 else PALETTE["slate_mid"]
        )
        for x in range(6, 58):
            if y in (20, 34) and (x + y) % 2 == 0:
                px[x, y] = PALETTE["slate_bg"] if y == 20 else PALETTE["slate_mid"]
            else:
                px[x, y] = row_col

    # Corner geometric pixel sparkles
    for sx, sy in [(13, 12), (50, 12), (18, 19), (45, 18)]:
        px[sx, sy] = PALETTE["gold_bright"]
        for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            px[sx + dx, sy + dy] = PALETTE["gold_dark"]

    # 2. Sandstone courtyard plinth at bottom (rows 47..57)
    put_rect(px, 6, 48, 57, 57, PALETTE["sand_dark"])
    put_rect(px, 6, 48, 57, 49, PALETTE["sand_light"])
    for y in range(50, 58):
        for x in range(6, 58):
            if (x // 6 + y // 3) % 2 == 0:
                px[x, y] = PALETTE["sand_mid"]
            elif x % 6 == 0 or y % 3 == 0:
                px[x, y] = PALETTE["sand_shadow"]

    # Emerald mosaic carpet strip leading to central arch
    put_rect(px, 26, 49, 37, 57, PALETTE["emerald_dark"])
    put_rect(px, 28, 49, 35, 57, PALETTE["emerald_theme"])

    # 3. Symmetrical twin sandstone minarets (left x=9..14, right x=49..54)
    for mx in (9, 49):
        # Minaret shaft
        put_rect(px, mx, 23, mx + 5, 47, PALETTE["sand_mid"])
        put_rect(px, mx, 23, mx + 1, 47, PALETTE["sand_light"])
        put_rect(px, mx + 4, 23, mx + 5, 47, PALETTE["sand_dark"])
        # Balcony gallery
        put_rect(px, mx - 1, 21, mx + 6, 22, PALETTE["gold_mid"])
        put_rect(px, mx - 1, 23, mx + 6, 23, PALETTE["sand_shadow"])
        # Upper lantern turret (architectural arches only)
        put_rect(px, mx + 1, 16, mx + 4, 20, PALETTE["sand_light"])
        put_rect(px, mx + 2, 17, mx + 3, 19, PALETTE["gold_bright"])
        # Small emerald cupola & gold spire on each minaret
        put_rect(px, mx + 1, 14, mx + 4, 15, PALETTE["emerald_mid"])
        put_rect(px, mx + 2, 12, mx + 3, 13, PALETTE["emerald_bright"])
        px[mx + 2, 10] = PALETTE["gold_bright"]
        px[mx + 2, 11] = PALETTE["gold_mid"]

    # 4. Main Masjid Sanctuary Facade (x=16..47, y=32..47)
    put_rect(px, 16, 33, 47, 47, PALETTE["sand_mid"])
    put_rect(px, 16, 33, 18, 47, PALETTE["sand_light"])
    put_rect(px, 45, 33, 47, 47, PALETTE["sand_dark"])
    # Battlement / cornice trim with gold band
    put_rect(px, 15, 31, 48, 32, PALETTE["sand_light"])
    put_rect(px, 16, 32, 47, 32, PALETTE["gold_mid"])
    for cx in range(16, 48, 4):
        put_rect(px, cx, 30, cx + 1, 30, PALETTE["sand_light"])

    # Side arched lantern windows (warm lit amber-gold)
    for wx in (19, 41):
        put_rect(px, wx, 38, wx + 3, 44, PALETTE["sand_shadow"])
        put_rect(px, wx + 1, 37, wx + 2, 44, PALETTE["gold_mid"])
        put_rect(px, wx + 1, 38, wx + 2, 41, PALETTE["gold_bright"])

    # Central pointed Islamic entrance arch (x=26..37, y=36..47)
    put_rect(px, 26, 36, 37, 47, PALETTE["gold_dark"])
    put_rect(px, 27, 37, 36, 47, PALETTE["emerald_dark"])
    put_rect(px, 29, 39, 34, 47, PALETTE["slate_deep"])
    # Pointed arch crown
    put_rect(px, 28, 38, 35, 39, PALETTE["emerald_dark"])
    put_rect(px, 30, 36, 33, 37, PALETTE["emerald_dark"])
    # Warm inviting sanctuary glow strip at base of arch
    put_rect(px, 30, 42, 33, 47, PALETTE["emerald_theme"])
    put_rect(px, 31, 43, 32, 46, PALETTE["gold_mid"])

    # 5. Grand Emerald Pixel-Art Masjid Dome (centered at x=31.5, base y=30, apex y=16)
    # Drum under dome
    put_rect(px, 21, 28, 42, 30, PALETTE["sand_light"])
    put_rect(px, 21, 29, 42, 29, PALETTE["gold_mid"])

    dome_cx = 31.5
    for y in range(16, 28):
        # Smooth pointed-arch / onion-dome curve
        t = (28 - y) / 12.0  # 0 at base -> 1 at apex
        half_w = int(round(11.0 * ((1.0 - t * t) ** 0.55)))
        if y == 16:
            half_w = 2
        elif y == 17:
            half_w = 4
        x_left = int(round(dome_cx - half_w))
        x_right = int(round(dome_cx + half_w))
        for x in range(x_left, x_right + 1):
            rel = (x - x_left) / max(1, (x_right - x_left))
            # Left-top sunlit emerald highlight, mid emerald body, right deep shadow + 16-bit dithering
            if x == x_left or x == x_right or y == 16:
                px[x, y] = PALETTE["emerald_dark"]
            elif rel < 0.28:
                px[x, y] = PALETTE["emerald_bright"]
            elif rel < 0.36 and (x + y) % 2 == 0:
                px[x, y] = PALETTE["emerald_bright"]
            elif rel < 0.72:
                px[x, y] = PALETTE["emerald_mid"]
            elif rel < 0.82 and (x + y) % 2 == 0:
                px[x, y] = PALETTE["emerald_mid"]
            else:
                px[x, y] = PALETTE["emerald_theme"]

    # Ribbed gold finial spire & Golden Crescent (y=7..15)
    put_rect(px, 31, 13, 32, 15, PALETTE["gold_dark"])
    px[31, 14] = PALETTE["gold_bright"]

    # Crisp pixel-art Golden Crescent centered above dome (outer r=4.2, inner cutout shifted right-up)
    c_ox, c_oy = 31.5, 9.5
    c_ix, c_iy = 33.1, 8.7
    for y in range(5, 14):
        for x in range(27, 37):
            d_out = ((x - c_ox) ** 2 + (y - c_oy) ** 2) ** 0.5
            d_in = ((x - c_ix) ** 2 + (y - c_iy) ** 2) ** 0.5
            if d_out <= 3.9 and d_in >= 2.75:
                px[x, y] = PALETTE["gold_bright"] if (x + y) % 2 == 0 else PALETTE["gold_mid"]

    return img


def main():
    root = Path(__file__).resolve().parent.parent
    base = draw_base_64()

    targets = [
        (root / "www" / "favicon.png", 64),
        (root / "www" / "assets" / "icon-192.png", 192),
        (root / "www" / "assets" / "icon-512.png", 512),
    ]

    for out_path, size in targets:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        scaled = base if size == 64 else base.resize((size, size), Image.Resampling.NEAREST)
        scaled.save(out_path, format="PNG", optimize=True)
        print(f"Generated {out_path.relative_to(root)} ({scaled.width}x{scaled.height})")


if __name__ == "__main__":
    main()
