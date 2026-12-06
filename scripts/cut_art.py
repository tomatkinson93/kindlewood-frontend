"""Cut a generated sheet into the battle's art (docs/TACTICS_ASSETS.md §8). Needs Python with Pillow and numpy.

  python3 scripts/cut_art.py props <sheet> name[:width] [name[:width] ...]
  python3 scripts/cut_art.py tiles <sheet> name [name ...] [--calm grass]

A sheet is one picture holding one or more pieces on a clear or a white ground, at whatever size the generator made
(a tree some 500 pixels wide is usual). The names are given in reading order: row by row, left to right. A name of
"-" skips that piece.

props  Each piece is cut out, its ground taken away, and brought down to the width asked (default 104), as for a tile
       128 wide: the board draws it at half that. A tree is about 150 wide, a rock 104, a broken pillar 96. Pieces
       given no width of their own keep the scale of the first piece on the sheet that has one.
tiles  Each piece is a block of ground seen from the corner. Only its top is kept (the board draws the earth under it,
       so blocks at different heights still join): a diamond, 128 by 64, its dark outline left off.
       --calm <ground> makes most of that ground's tops plain (the flowers, tufts and pebbles taken off, and mirrored
       copies added) and keeps the first and last as they came, so a field is not flowers on every tile.

Files go to assets/tactics/props or assets/tactics/tiles; run node scripts/pack_tactics.js afterwards.
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'tactics')


def load(path):
    im = Image.open(path).convert('RGBA')
    a = np.array(im)
    if (a[..., 3] > 128).mean() > 0.9:      # a white ground, not a clear one: take away what is pale and joined to the corners
        rgb = im.convert('RGB'); key = (255, 0, 255)
        for xy in [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)]:
            ImageDraw.floodfill(rgb, xy, key, thresh=100)
        k = np.array(rgb); gone = (k[..., 0] == 255) & (k[..., 1] == 0) & (k[..., 2] == 255)
        a[..., 3] = np.where(gone, 0, 255)
        a[..., 3] = np.array(Image.fromarray(a[..., 3]).filter(ImageFilter.MinFilter(5)))      # and the pale rim the white leaves round each piece
    else:
        a[..., 3] = np.where(a[..., 3] > 128, 255, 0)
    return a


def runs(on, gap):
    out, start, last = [], None, None
    for i, v in enumerate(on):
        if not v:
            continue
        if start is None:
            start = i
        elif i - last > gap:
            out.append((start, last + 1)); start = i
        last = i
    if start is not None:
        out.append((start, last + 1))
    return [r for r in out if r[1] - r[0] > 12]


def pieces(a, gap=14, rowgap=None):
    """The separate pictures on a sheet, in reading order."""
    m = a[..., 3] > 0
    out = []
    for y0, y1 in runs(m.any(axis=1), rowgap or gap):
        for x0, x1 in runs(m[y0:y1].any(axis=0), gap):
            ys = np.where(m[y0:y1, x0:x1].any(axis=1))[0]
            out.append(a[y0 + ys.min():y0 + ys.max() + 1, x0:x1])
    return out


def small(a, w, h, colours=48):
    """A piece brought down to w by h: a hard edge, and a small palette."""
    im = Image.fromarray(a, 'RGBA')
    pre = np.array(im).astype(float); al = pre[..., 3:4] / 255      # colours weighed by how solid they are, so the clear ground adds no dark rim
    rgb = Image.fromarray((pre[..., :3] * al).astype(np.uint8), 'RGB').resize((w, h), Image.LANCZOS)
    av = np.array(im.getchannel('A').resize((w, h), Image.LANCZOS)).astype(float) / 255
    col = np.clip(np.array(rgb).astype(float) / np.maximum(av[..., None], 0.02), 0, 255).astype(np.uint8)
    q = Image.fromarray(col, 'RGB').quantize(colours, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    return Image.fromarray(np.dstack([np.array(q), np.where(av > 0.5, 255, 0).astype(np.uint8)]), 'RGBA')


def top(a):
    """The top of a block of ground: the diamond alone, 128 by 64."""
    m = a[..., 3] > 0
    h, w = m.shape
    yl = np.where(m[:, 2])[0].min(); yr = np.where(m[:, w - 3])[0].min()
    apex = np.where(m[:, w // 2 - 3:w // 2 + 4].any(axis=1))[0].min()
    mid = (yl + yr) / 2 + 3
    half = mid - apex      # a generated block is often a little flatter than two to one; the board's diamond is exact, so the top is stretched a hair
    inset = max(3, w // 50)
    box = (inset * 2, mid - half + inset, w - inset * 2, mid + half - inset)
    cols, counts = np.unique(a[m][:, :3] // 8 * 8, axis=0, return_counts=True)
    base = Image.new('RGB', (w, h), tuple(int(v) for v in cols[counts.argmax()]))
    base.paste(Image.fromarray(a, 'RGBA').convert('RGB'), mask=Image.fromarray((m * 255).astype(np.uint8)))
    im = base.resize((128, 64), Image.LANCZOS, box=box)
    return im.quantize(40, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')


def plain(im, seed, far=70):
    """The same ground with what stands out from it taken off."""
    a = np.array(im).astype(float)
    med = np.median(a.reshape(-1, 3), axis=0)
    out_ = (np.abs(a - med).sum(axis=2) > far).astype(np.uint8) * 255
    out_ = np.array(Image.fromarray(out_).filter(ImageFilter.MaxFilter(5))) > 0
    rng = np.random.default_rng(seed)
    a[out_] = med + rng.integers(-5, 6, size=(int(out_.sum()), 1))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def write(im, folder, name):
    os.makedirs(os.path.join(ROOT, folder), exist_ok=True)
    im.save(os.path.join(ROOT, folder, name + '.png'), optimize=True)
    print(f'  {folder}/{name}.png  {im.width}x{im.height}')


def main(argv):
    if len(argv) < 3 or argv[0] not in ('props', 'tiles'):
        print(__doc__); return 1
    mode, sheet, rest = argv[0], argv[1], argv[2:]
    calm = None
    if '--calm' in rest:
        i = rest.index('--calm'); calm = rest[i + 1]; rest = rest[:i] + rest[i + 2:]
    a = load(sheet)
    if mode == 'props':
        ps = pieces(a)
        if len(ps) != len(rest):
            print(f'{len(ps)} pieces on the sheet, {len(rest)} names given'); return 1
        scale = None
        for p, spec in zip(ps, rest):
            if ':' in spec:
                scale = int(spec.split(':')[1]) / p.shape[1]; break
        for p, spec in zip(ps, rest):
            name = spec.split(':')[0]
            if name == '-':
                continue
            w = int(spec.split(':')[1]) if ':' in spec else round(p.shape[1] * scale) if scale else 104
            write(small(p, w, round(p.shape[0] * w / p.shape[1])), 'props', name)
        return 0
    ps = pieces(a, rowgap=3)
    if len(ps) != len(rest):
        print(f'{len(ps)} pieces on the sheet, {len(rest)} names given'); return 1
    tops = {name: top(p) for p, name in zip(ps, rest) if name != '-'}
    if calm:
        mine = [n for n in tops if n == calm or (n.startswith(calm + '_') and n[len(calm) + 1:].isdigit())]
        full = [tops.pop(n) for n in mine]
        still = [plain(im, i + 1) for i, im in enumerate(full)]
        out = still + [im.transpose(Image.FLIP_LEFT_RIGHT) for im in still] + ([full[0], full[-1]] if len(full) > 1 else full)
        for i, im in enumerate(out):
            tops[calm if i == 0 else f'{calm}_{i + 1}'] = im
    for name, im in tops.items():
        write(im, 'tiles', name)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
