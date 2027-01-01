"""위젯 키트 v3에 없는 위젯의 그림을 같은 바탕과 같은 입체감으로 그린다. 실행: python3 tools/draw_widgets.py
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

def forest(d):
    def tree(x, top, base, w):
        h = base - top
        for a, b, k in ((0, .50, .62), (.27, .80, 1)):
            r = 4
            p = [(x, top + h * a + r), (x + w * k - r, top + h * b - r), (x - w * k + r, top + h * b - r)]
            d.polygon([(q[0] * S, q[1] * S) for q in p], fill=255)
            line(d, [*p, p[0]], 2 * r)
        line(d, [(x, top + h * .7), (x, base)], 9)
    tree(54, 72, 131, 20); tree(138, 72, 131, 20)
    tree(96, 42, 139, 29)
def bayes(d):
    for m, s, h in ((74, 15, 70), (121, 17, 52)):
        line(d, [(x, 128 - h * math.exp(-((x - m) ** 2) / (2 * s * s))) for x in np.linspace(m - 2.6 * s, min(160, m + 2.6 * s), 90)], 9)
    line(d, [(38, 133), (156, 133)], 8)
def svm(d):
    line(d, [(70, 142), (122, 44)], 13)
    for o in (-27, 27): line(d, [(74 + o, 134), (118 + o, 52)], 5)
    for x, y in ((47, 70), (145, 117)): dot(d, x, y, 10)
    for x, y in ((66, 44), (126, 143)): dot(d, x, y, 8)
def neural(d):
    L = [[(45, 68), (45, 118)], [(96, 46), (96, 93), (96, 140)], [(147, 68), (147, 118)]]
    for a, b in zip(L, L[1:]):
        for p in a:
            for q in b: line(d, [p, q], 5)
    for l in L:
        for p in l: dot(d, *p, 13)
def pca(d):
    c, s = math.cos(math.radians(-38)), math.sin(math.radians(-38))
    at = lambda u, v: (96 + c * u - s * v, 92 + s * u + c * v)
    def arrow(p, q, w, h):
        line(d, [p, q], w)
        a = math.atan2(q[1] - p[1], q[0] - p[0])
        line(d, [(q[0] - h * math.cos(a - .72), q[1] - h * math.sin(a - .72)), q, (q[0] - h * math.cos(a + .72), q[1] - h * math.sin(a + .72))], w)
    arrow(at(-60, 0), at(62, 0), 10, 21)
    arrow(at(-8, 6), at(-8, -42), 8, 15)
    for u, v, r in ((-38, 21, 8), (-4, 24, 8), (28, 23, 7), (22, -22, 8), (-38, -21, 7)): dot(d, *at(u, v), r)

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

VIOLET, PINK = (116, 90, 204), (222, 76, 120)
for name, base, draw, ink in (("forest", "tree", forest, VIOLET), ("bayes", "knn", bayes, VIOLET), ("svm", "logistic", svm, VIOLET), ("neural", "kmeans", neural, VIOLET), ("pca", "impute", pca, PINK)):
    mask = Image.new("L", (N * S, N * S)); draw(ImageDraw.Draw(mask))
    full = put(plate(KIT / f"webp/{base}.webp", False), mask, False, (253, 252, 255))
    full.save(KIT / f"webp/{name}.webp", quality=92, method=6)
    full.resize((72, 72), Image.LANCZOS).save(KIT / f"small/{name}.webp", quality=92, method=6)
    put(plate(KIT / f"waiting/webp/{base}.webp", True), mask, True, ink).save(KIT / f"waiting/webp/{name}.webp", quality=92, method=6)
