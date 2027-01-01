"""위젯 키트 v4에 없는 위젯의 그림을 같은 바탕과 같은 입체감으로 그린다. 실행: python3 tools/draw_widgets.py
키트의 그림에서 흰 무늬를 지워 바탕을 얻고, 그 위에 새 무늬를 올린다. 직접 그린 그림이 생기면 같은 이름으로 덮어쓰면 된다."""
import math, pathlib
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, gaussian_filter

KIT = pathlib.Path(__file__).parent.parent / "src/widget-kit"
N, S = 192, 8

def plate(path, waiting):
    a = np.asarray(Image.open(path).convert("RGBA")).astype(float)
    rgb = a[..., :3]
    yy, xx = np.mgrid[0:N, 0:N]
    inner = (xx > 18) & (xx < N - 18) & (yy > 16) & (yy < N - 24)
    spread = rgb.max(-1) - rgb.min(-1)
    glyph = inner & ((spread > 24) if waiting else (rgb.min(-1) > 165))
    hole = binary_dilation(glyph, iterations=9) & inner
    fit = inner & ~hole
    u, v = (xx - 96) / 96, (yy - 96) / 96
    B = np.stack([u**i * v**j for i in range(4) for j in range(4 - i)], -1)
    out = rgb.copy()
    soft = np.clip(gaussian_filter(hole.astype(float), 2) * 1.6, 0, 1)[..., None]
    soft = np.maximum(soft, hole[..., None])
    rng = np.random.default_rng(1)
    noise = gaussian_filter(rng.normal(0, 1, (N, N)), .6)[..., None] * (.6 if waiting else 2.2)
    for c in range(3):
        w, *_ = np.linalg.lstsq(B[fit], rgb[..., c][fit], rcond=None)
        out[..., c] = B @ w
    return np.dstack([rgb * (1 - soft) + (out + noise) * soft, a[..., 3]])

def line(d, pts, w):
    pts = [(x * S, y * S) for x, y in pts]
    d.line(pts, fill=255, width=int(w * S), joint="curve")
    for x, y in (pts[0], pts[-1]): d.ellipse([x - w * S / 2, y - w * S / 2, x + w * S / 2, y + w * S / 2], fill=255)
def dot(d, x, y, r): d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=255)

def bars(d, x, tops, base, w, gap):
    for i, t in enumerate(tops): line(d, [(x + i * (w + gap), t), (x + i * (w + gap), base)], w)
def corner(d, w=9): line(d, [(46, 48), (46, 138), (146, 138)], w)
def dash(d, p, q, n, w):
    for i in range(n):
        a, b = i / n + .1 / n, (i + .62) / n
        at = lambda t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
        line(d, [at(a), at(b)], w)

def stats(d):  # 위아래로 뻗은 작은 막대와 가운데 선
    line(d, [(40, 94), (152, 94)], 8)
    for x, u, v in ((56, 62, 110), (83, 44, 126), (110, 70, 140), (137, 54, 116)):
        line(d, [(x, u), (x, 78)], 13); line(d, [(x, 110), (x, v)], 13)
def continuize(d):  # 모양이 0과 1로
    d.rounded_rectangle([44 * S, 52 * S, 86 * S, 136 * S], radius=21 * S, outline=255, width=12 * S)
    line(d, [(108, 70), (128, 57), (128, 131)], 12); line(d, [(110, 131), (146, 131)], 12)
def discretize(d):  # 이어진 점들을 세 구간으로
    for x, y in ((48, 62), (66, 74), (91, 56), (104, 72), (130, 60), (146, 73)): dot(d, x, y, 8)
    for x in (40, 81, 122): line(d, [(x, 104), (x, 126), (x + 30, 126), (x + 30, 104)], 8)
def groupby(d):  # 여럿이 모여 하나로
    for x in (52, 96, 140): dot(d, x, 52, 12)
    for x in (52, 140): line(d, [(x, 76), (x, 92), (96, 92)], 7)
    line(d, [(96, 76), (96, 112)], 7)
    d.rounded_rectangle([70 * S, 112 * S, 122 * S, 144 * S], radius=10 * S, fill=255)
def formula(d):  # 사칙 기호
    line(d, [(47, 68), (83, 68)], 11); line(d, [(65, 50), (65, 86)], 11)
    line(d, [(110, 68), (146, 68)], 11)
    line(d, [(52, 110), (78, 136)], 11); line(d, [(78, 110), (52, 136)], 11)
    line(d, [(110, 115), (146, 115)], 11); line(d, [(110, 133), (146, 133)], 11)
def bar(d):  # 축과 굵은 막대
    corner(d); bars(d, 72, (92, 62, 104), 117, 18, 10)
def zigzag(d):
    corner(d); P = [(66, 110), (90, 78), (112, 96), (142, 56)]
    line(d, P, 9)
    for p in P: dot(d, *p, 10)
def violin(d):
    for x, k in ((66, 1), (126, -1)):
        half = [(y, 4 + 21 * math.exp(-((y - (104 if k > 0 else 78)) ** 2) / 420) + 9 * math.exp(-((y - (66 if k > 0 else 118)) ** 2) / 260)) for y in np.linspace(42, 144, 70)]
        d.polygon([(S * (x + w), S * y) for y, w in half] + [(S * (x - w), S * y) for y, w in half[::-1]], fill=255)
        dot(d, x, 42, 4); dot(d, x, 144, 4)
def heatmap(d):
    for i in range(3):
        for j in range(3):
            r = ((15, 9, 13), (8, 15, 10), (13, 11, 15))[i][j]
            x, y = 57 + j * 39, 54 + i * 39
            d.rounded_rectangle([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], radius=int(min(6, r * .5) * S), fill=255)
def silhouette(d):
    line(d, [(46, 42), (46, 146)], 7)
    for y, w in ((50, 96), (64, 82), (78, 52), (108, 88), (122, 66), (136, 34)): line(d, [(60, y), (60 + w, y)], 9)
def roc(d):
    corner(d)
    dash(d, (62, 124), (142, 52), 5, 6)
    line(d, [(62 + 82 * t, 124 - 74 * t ** .28) for t in np.linspace(0, 1, 60)], 10)
def importance(d):
    for y, w in ((56, 100), (80, 74), (104, 48), (128, 26)): line(d, [(48, y), (48 + w, y)], 14)

def put(base, mask, waiting, ink):
    m = np.asarray(mask.resize((N, N), Image.LANCZOS)).astype(float) / 255
    yy = np.mgrid[0:N, 0:N][0] / N
    rgb = base[..., :3].copy()
    near = np.roll(gaussian_filter(m, 1.6), 2, 0); far = np.roll(gaussian_filter(m, 4), 4, 0)
    dark = np.clip(rgb * (.72 if waiting else .42), 0, 255)
    k = np.clip((.35 if waiting else .55) * near + (.2 if waiting else .4) * far, 0, 1)[..., None]
    rgb = rgb * (1 - k) + dark * k
    # 위는 밝고 아래 가장자리는 살짝 어둡게 해서 도톰하게 보이게 한다.
    h = gaussian_filter(m, 1.8)
    edge = np.clip(np.roll(h, -2, 0) - np.roll(h, 2, 0), -1, 1)[..., None]
    face = np.ones((N, N, 3)) * np.array(ink, float) + edge * (34 if waiting else 7)
    face = np.clip(face - np.clip(-edge, 0, 1) * (22 if waiting else 34) - (yy[..., None] - .5) * 10, 0, 255)
    rgb = rgb * (1 - m[..., None]) + face * m[..., None]
    return Image.fromarray(np.dstack([rgb, base[..., 3]]).clip(0, 255).astype("uint8"), "RGBA")

ORANGE, PINK, BLUE, GREEN = (236, 138, 30), (222, 76, 120), (46, 134, 222), (31, 154, 124)
LIST = (("stats", "table", stats, ORANGE), ("continuize", "columns", continuize, PINK), ("discretize", "rows", discretize, PINK), ("groupby", "merge", groupby, PINK), ("formula", "impute", formula, PINK),
        ("bar", "scatter", bar, BLUE), ("line", "dist", zigzag, BLUE), ("violin", "box", violin, BLUE), ("heatmap", "correlation", heatmap, BLUE), ("silhouette", "treeview", silhouette, BLUE),
        ("roc", "test", roc, GREEN), ("importance", "predict", importance, GREEN))
for name, base, draw, ink in LIST:
    mask = Image.new("L", (N * S, N * S)); draw(ImageDraw.Draw(mask))
    full = put(plate(KIT / f"webp/{base}.webp", False), mask, False, (253, 252, 255))
    full.save(KIT / f"webp/{name}.webp", quality=92, method=6)
    full.resize((72, 72), Image.LANCZOS).save(KIT / f"small/{name}.webp", quality=92, method=6)
    put(plate(KIT / f"waiting/webp/{base}.webp", True), mask, True, ink).save(KIT / f"waiting/webp/{name}.webp", quality=92, method=6)
