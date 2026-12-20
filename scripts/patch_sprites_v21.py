#!/usr/bin/env python3
"""
In-place idempotent sprite patcher for Islamic Community & Dawah Tycoon v2.1.0.

1. Extracts fresh copies of all 59 sprites_hd/*.png and 59 sprites_retro/*.png
   from Pixelated_Sprites_v2_DualRes.zip into www/assets/.
2. Part A: Removes trapped interior pure/near-white (#FFFFFF) background holes
   without touching solid white building walls (uses Night Frame 2 verification
   for non-open-frame structures). Scrubs 1px bright neutral fringe around newly
   opened transparent holes.
3. Part B: Patches bd_pukur_ghat_strip.png (HD & Retro) to remove the underground
   soil/glass cutaway, paint a crisp frame-matched recessed grass + terracotta
   brick bank along the front 2:1 diamond edge, and shift the frame down flush.
4. Verifies all 59 HD + 59 Retro PNGs reload cleanly and match sprites_manifest.json.
"""

from collections import deque
import json
import os
from pathlib import Path
import zipfile

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ZIP_PATH = ROOT / 'Pixelated_Sprites_v2_DualRes.zip'
ASSETS_DIR = ROOT / 'www' / 'assets'
MANIFEST_PATH = ASSETS_DIR / 'sprites_manifest.json'

FORBIDDEN_TERMS = ('graveyard', 'koborsthan', 'cemetery')

OPEN_FRAME_SPRITES = {
    'food_tent',
    'iftar_pavilion',
    'mahfil_stage',
    'water_station',
    'dawah_stall',
    'bd_kacha_bazar',
    'bd_rickshaw_stand',
    'city_water_tower',
    'city_flower_garden',
    'city_tree_grove',
    'city_electric_substation',
    'city_bus_stop',
    'construction_stage',
    'vacant_lot',
}


def is_near_white(r: int, g: int, b: int, a: int) -> bool:
    if a == 0:
        return False
    mn = min(r, g, b)
    mx = max(r, g, b)
    return mn >= 232 and (mx - mn) <= 15


def is_pure_white(r: int, g: int, b: int, a: int) -> bool:
    if a == 0:
        return False
    mn = min(r, g, b)
    mx = max(r, g, b)
    return mn >= 242 and (mx - mn) <= 8


def is_night_white(r: int, g: int, b: int, a: int) -> bool:
    if a == 0:
        return False
    mn = min(r, g, b)
    mx = max(r, g, b)
    return mn >= 225 and (mx - mn) <= 18


def extract_fresh_sprites() -> tuple[list[Path], list[Path]]:
    hd_dir = ASSETS_DIR / 'sprites_hd'
    retro_dir = ASSETS_DIR / 'sprites_retro'
    hd_dir.mkdir(parents=True, exist_ok=True)
    retro_dir.mkdir(parents=True, exist_ok=True)

    hd_paths: list[Path] = []
    retro_paths: list[Path] = []

    with zipfile.ZipFile(ZIP_PATH, 'r') as zf:
        for name in sorted(zf.namelist()):
            lower = name.lower()
            if any(term in lower for term in FORBIDDEN_TERMS):
                continue
            if name.startswith('sprites_hd/') and name.endswith('.png'):
                out_path = hd_dir / os.path.basename(name)
                out_path.write_bytes(zf.read(name))
                hd_paths.append(out_path)
            elif name.startswith('sprites_retro/') and name.endswith('.png'):
                out_path = retro_dir / os.path.basename(name)
                out_path.write_bytes(zf.read(name))
                retro_paths.append(out_path)

    return hd_paths, retro_paths


def remove_trapped_white_holes(im: Image.Image, sprite_key: str) -> tuple[int, int]:
    """Return (cleared_components, cleared_pixels)."""
    w, h = im.size
    fw = w // 4
    px = im.load()

    # Keep an unmodified snapshot of Frame 2 (night) before any frame is mutated
    night_snap = [
        [px[2 * fw + x, y] for x in range(fw)]
        for y in range(h)
    ]

    total_comps = 0
    total_px = 0

    for f in range(4):
        ox = f * fw
        visited = [[False] * fw for _ in range(h)]
        newly_cleared: list[tuple[int, int]] = []

        for y in range(h):
            for x in range(fw):
                if visited[y][x]:
                    continue
                r, g, b, a = px[ox + x, y]
                if not is_near_white(r, g, b, a):
                    continue

                q = deque([(x, y)])
                visited[y][x] = True
                comp: list[tuple[int, int]] = []
                touches_trans = False
                has_pure_core = False

                while q:
                    cx, cy = q.popleft()
                    comp.append((cx, cy))
                    cr, cg, cb, ca = px[ox + cx, cy]
                    if is_pure_white(cr, cg, cb, ca):
                        has_pure_core = True

                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if nx < 0 or ny < 0 or nx >= fw or ny >= h:
                            touches_trans = True
                            continue
                        nr, ng, nb, na = px[ox + nx, ny]
                        if na == 0:
                            touches_trans = True
                        elif not visited[ny][nx] and is_near_white(nr, ng, nb, na):
                            visited[ny][nx] = True
                            q.append((nx, ny))

                if touches_trans or not has_pure_core:
                    continue

                should_clear = False
                if f == 0 or sprite_key in OPEN_FRAME_SPRITES:
                    should_clear = True
                else:
                    night_hits = sum(
                        1 for cx, cy in comp if is_night_white(*night_snap[cy][cx])
                    )
                    should_clear = (night_hits / len(comp)) >= 0.50

                if should_clear:
                    total_comps += 1
                    for cx, cy in comp:
                        px[ox + cx, cy] = (0, 0, 0, 0)
                        newly_cleared.append((cx, cy))

        # 1px fringe scrub bordering newly opened transparent holes
        fringe_to_clear: list[tuple[int, int]] = []
        seen_fringe: set[tuple[int, int]] = set()
        for cx, cy in newly_cleared:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if nx < 0 or ny < 0 or nx >= fw or ny >= h:
                    continue
                if (nx, ny) in seen_fringe:
                    continue
                r, g, b, a = px[ox + nx, ny]
                if a == 0:
                    continue
                lum = (r + g + b) / 3.0
                sat = max(r, g, b) - min(r, g, b)
                if lum >= 222 and sat <= 24:
                    seen_fringe.add((nx, ny))
                    fringe_to_clear.append((nx, ny))

        for nx, ny in fringe_to_clear:
            px[ox + nx, ny] = (0, 0, 0, 0)

        total_px += len(newly_cleared) + len(fringe_to_clear)

    return total_comps, total_px


def _scale_rgb(c: tuple[int, int, int], factor: float) -> tuple[int, int, int]:
    return (
        max(0, min(255, int(round(c[0] * factor)))),
        max(0, min(255, int(round(c[1] * factor)))),
        max(0, min(255, int(round(c[2] * factor)))),
    )


def _sample_pukur_palette(frame_px, fw: int, fh: int, f_idx: int, rim_fn, bank_thickness: int):
    # Frame-matched fallbacks
    if f_idx == 0:
        grass_fb = ((164, 127, 87), (142, 105, 70), (110, 78, 52))
        brick_fb = ((186, 119, 85), (150, 86, 60), (104, 59, 39))
        shadow_fb = (62, 44, 34)
    elif f_idx == 2:
        grass_fb = ((44, 80, 62), (35, 62, 58), (24, 46, 52))
        brick_fb = ((88, 72, 68), (64, 56, 64), (42, 39, 47))
        shadow_fb = (18, 36, 48)
    else:
        grass_fb = ((135, 168, 108), (99, 126, 63), (62, 89, 60))
        brick_fb = ((183, 112, 82), (140, 78, 54), (95, 50, 31))
        shadow_fb = (38, 74, 82)

    grass_samples: list[tuple[int, int, int]] = []
    brick_samples: list[tuple[int, int, int]] = []
    water_samples: list[tuple[int, int, int]] = []

    step = max(1, fw // 64)
    for lx in range(0, fw, step):
        y_limit = max(0, rim_fn(lx) - bank_thickness - 8)
        for y in range(0, y_limit, step):
            r, g, b, a = frame_px[lx, y]
            if a < 200:
                continue
            lum = (r + g + b) / 3.0
            if lum < 25 or lum > 220:
                continue
            if f_idx == 0:
                # Earth/turf palette in construction frame
                if r > g > b and 65 <= r <= 190 and (r - b) >= 25:
                    if (r - g) >= 42:
                        brick_samples.append((r, g, b))
                    else:
                        grass_samples.append((r, g, b))
                elif b >= r + 15 and g >= r + 10:
                    water_samples.append((r, g, b))
            else:
                if g >= r + 8 and g >= b + 6 and lum >= (26 if f_idx == 2 else 55):
                    grass_samples.append((r, g, b))
                elif r >= g + 10 and r >= b + 6 and lum >= (30 if f_idx == 2 else 50):
                    brick_samples.append((r, g, b))
                elif b >= r + 10 and g >= r + 6:
                    water_samples.append((r, g, b))

    def pick_triple(samples, fb):
        if len(samples) < 6:
            return fb
        samples.sort(key=lambda c: c[0] + c[1] + c[2])
        n = len(samples)
        dark = samples[max(0, int(n * 0.2))]
        mid = samples[int(n * 0.5)]
        light = samples[min(n - 1, int(n * 0.82))]
        return (light, mid, dark)

    grass = pick_triple(grass_samples, grass_fb)
    brick = pick_triple(brick_samples, brick_fb)
    if len(water_samples) >= 4:
        water_samples.sort(key=lambda c: c[0] + c[1] + c[2])
        w_base = water_samples[int(len(water_samples) * 0.35)]
        shadow = _scale_rgb(w_base, 0.55)
    else:
        shadow = shadow_fb

    return grass, brick, shadow


def patch_bd_pukur_ghat(path: Path, cutaway_h: int, bank_thickness: int, grass_bevel: int) -> None:
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    fw = w // 4
    fh = h
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))

    def rim_fn(lx: int) -> int:
        return int(round((fh - 1 - cutaway_h) - abs(lx - (fw - 1) / 2.0) * 0.5))

    mortar_period = 4 if fw >= 200 else 2

    for f in range(4):
        frame = im.crop((f * fw, 0, (f + 1) * fw, fh))
        fpx = frame.load()

        (g_light, g_mid, g_dark), (b_light, b_mid, b_dark), water_shadow = _sample_pukur_palette(
            fpx, fw, fh, f, rim_fn, bank_thickness
        )
        g_rim_edge = _scale_rgb(g_dark, 0.82)

        # Erase underground cutaway pixels below the 2:1 ground rim
        for lx in range(fw):
            yr = rim_fn(lx)
            has_opaque_above = False
            for y in range(max(0, yr - bank_thickness * 2), min(fh, yr + 1)):
                if fpx[lx, y][3] > 0:
                    has_opaque_above = True
                    break

            for y in range(yr + 1, fh):
                fpx[lx, y] = (0, 0, 0, 0)

            if not has_opaque_above:
                continue

            is_left_face = lx < (fw // 2)
            for d in range(bank_thickness):
                yy = yr - d
                if yy < 0 or yy >= fh:
                    continue
                if d == 0:
                    rgb = g_rim_edge
                elif d < grass_bevel:
                    dither = ((lx + yy) & 1) == 0
                    if is_left_face:
                        rgb = g_light if dither else g_mid
                    else:
                        rgb = g_mid if dither else g_dark
                elif d < bank_thickness - 1:
                    row_idx = d - grass_bevel
                    brick_x = lx + (mortar_period // 2 if (row_idx // 2) % 2 == 1 else 0)
                    is_mortar = (row_idx > 0 and row_idx % 2 == 0) or (brick_x % mortar_period == 0)
                    if is_mortar:
                        rgb = b_dark
                    else:
                        rgb = b_light if is_left_face else b_mid
                else:
                    rgb = water_shadow
                fpx[lx, yy] = (rgb[0], rgb[1], rgb[2], 255)

        # Shift entire patched frame DOWN vertically by cutaway_h so front vertex sits at y = fh - 1
        shifted = Image.new('RGBA', (fw, fh), (0, 0, 0, 0))
        shifted.paste(frame.crop((0, 0, fw, fh - cutaway_h)), (0, cutaway_h))
        out.paste(shifted, (f * fw, 0))

    out.save(path, 'PNG')


def main() -> None:
    if not ZIP_PATH.exists():
        raise FileNotFoundError(f'Missing source sprite zip: {ZIP_PATH}')

    manifest = json.loads(MANIFEST_PATH.read_text(encoding='utf-8'))
    hd_paths, retro_paths = extract_fresh_sprites()
    print(f'Extracted fresh sprites: {len(hd_paths)} HD, {len(retro_paths)} Retro')

    assert len(hd_paths) == 59, f'Expected 59 HD sprites, got {len(hd_paths)}'
    assert len(retro_paths) == 59, f'Expected 59 Retro sprites, got {len(retro_paths)}'

    patched_summary = []
    for res_label, paths in (('hd', hd_paths), ('retro', retro_paths)):
        res_comps = 0
        res_px = 0
        res_sprites = 0
        for p in paths:
            sprite_key = p.name.replace('_strip.png', '')
            im = Image.open(p).convert('RGBA')
            comps, px_count = remove_trapped_white_holes(im, sprite_key)
            im.save(p, 'PNG')
            if px_count > 0:
                res_sprites += 1
                res_comps += comps
                res_px += px_count
                if res_label == 'hd':
                    patched_summary.append((sprite_key, comps, px_count))
        print(f'Part A [{res_label}]: cleared {res_px} pixels ({res_comps} holes) across {res_sprites} strips')

    # Print top HD strips patched
    for key, comps, px_count in patched_summary:
        print(f'  HD hole patch: {key:26s} comps={comps:3d} px={px_count:5d}')

    # Part B: bd_pukur_ghat_strip.png recessed ground bank patch
    patch_bd_pukur_ghat(ASSETS_DIR / 'sprites_hd' / 'bd_pukur_ghat_strip.png', cutaway_h=44, bank_thickness=9, grass_bevel=3)
    patch_bd_pukur_ghat(ASSETS_DIR / 'sprites_retro' / 'bd_pukur_ghat_strip.png', cutaway_h=22, bank_thickness=5, grass_bevel=2)
    print('Part B: patched bd_pukur_ghat_strip.png (HD cutawayH=44, Retro cutawayH=22)')

    # Verify all 59 HD + 59 Retro PNGs reload cleanly and match manifest dimensions
    verified = 0
    for key, meta in sorted(manifest['sprites'].items()):
        for res_key in ('hd', 'retro'):
            dim = meta[res_key]
            d = manifest['resolutions'][res_key]['dir']
            p = ASSETS_DIR / d / meta['file']
            assert p.exists(), f'Missing patched sprite: {p}'
            with Image.open(p) as check_im:
                check_im.load()
                expected = (dim['stripWidth'], dim['stripHeight'])
                assert check_im.size == expected, f'{p}: expected {expected}, got {check_im.size}'
            verified += 1

    print(f'Verified {verified}/118 patched PNG strips cleanly against sprites_manifest.json.')


if __name__ == '__main__':
    main()
