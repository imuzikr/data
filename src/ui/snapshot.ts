/**
 * 캔버스를 그림으로 옮긴다. 화면에 놓인 것을 재어 다시 그리므로 화면 밖의 위젯도 들어가고,
 * 도구, 고른 표시, 배경의 점처럼 작업할 때만 필요한 것은 들어가지 않는다.
 */
export type Scope = 'all' | 'view'
interface Box { x: number; y: number; w: number; h: number }
const INK = '#1f2547'
const MAX_PIXELS = 16e6, MAX_SIDE = 8000

const q = <T extends Element>(root: ParentNode, sel: string) => [...root.querySelectorAll<T & Element>(sel)] as T[]
const px = (v: string) => parseFloat(v) || 0

/** 화면의 자리를 캔버스의 자리로 바꾸는 함수. 확대와 이동에 영향을 받지 않는다. */
function ruler() {
  const view = document.querySelector<HTMLElement>('.react-flow__viewport')!
  const o = view.getBoundingClientRect(), zoom = new DOMMatrix(getComputedStyle(view).transform).a || 1
  return { zoom, to: (r: { left: number; top: number; width: number; height: number }): Box => ({ x: (r.left - o.left) / zoom, y: (r.top - o.top) / zoom, w: r.width / zoom, h: r.height / zoom }) }
}
type Ruler = ReturnType<typeof ruler>

/** 글을 화면에 보이는 줄 그대로 쓴다. */
function write(c: CanvasRenderingContext2D, el: HTMLElement, at: Ruler, color?: string) {
  const s = getComputedStyle(el), frame = at.to(el.getBoundingClientRect())
  c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
  if ('letterSpacing' in c) c.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing
  c.fillStyle = color ?? s.color
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  const lines: { text: string; box: Box }[] = []
  const range = document.createRange(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const t = walk.currentNode as Text
    let i = 0
    for (const ch of t.data) {
      range.setStart(t, i)
      range.setEnd(t, i += ch.length)
      const r = range.getBoundingClientRect()
      if (ch === '\n' || !r.height) continue
      const b = at.to(r), last = lines[lines.length - 1]
      if (last && Math.abs(last.box.y - b.y) < b.h / 2) last.text += ch
      else lines.push({ text: ch, box: b })
    }
  }
  const shown = lines.filter(l => l.box.y + l.box.h / 2 < frame.y + frame.h)
  shown.forEach((l, i) => {
    let text = l.text.trimEnd()
    // 두 줄이 넘는 요약은 화면처럼 말줄임표로 끝낸다.
    if (i === shown.length - 1 && shown.length < lines.length) {
      while (text && c.measureText(text + '…').width > frame.w) text = text.slice(0, -1)
      text += '…'
    }
    const m = c.measureText(text)
    c.fillText(text, l.box.x, l.box.y + (l.box.h + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2)
  })
}

function plate(c: CanvasRenderingContext2D, el: Element, at: Ruler) {
  const s = getComputedStyle(el), b = at.to(el.getBoundingClientRect()), line = px(s.borderTopWidth), r = Math.min(px(s.borderTopLeftRadius), b.w / 2, b.h / 2)
  c.beginPath(); c.roundRect(b.x + line / 2, b.y + line / 2, b.w - line, b.h - line, Math.max(0, r - line / 2))
  c.fillStyle = s.backgroundColor; c.fill()
  if (line) { c.lineWidth = line; c.strokeStyle = s.borderTopColor; c.stroke() }
}
const words = (c: CanvasRenderingContext2D, root: Element, at: Ruler) => { for (const t of q<HTMLElement>(root, '.txt:not(.ph), .mk')) write(c, t, at) }

/** 줄 앞의 체크 칸 */
function ticks(c: CanvasRenderingContext2D, root: Element, at: Ruler) {
  for (const i of q<HTMLInputElement>(root, '.line input')) {
    const b = at.to(i.getBoundingClientRect()), color = getComputedStyle(i).borderTopColor, p = (x: number, y: number) => [b.x + b.w * x / 16, b.y + b.h * y / 16] as const
    c.beginPath(); c.roundRect(b.x + 0.75, b.y + 0.75, b.w - 1.5, b.h - 1.5, b.w * 0.25)
    c.fillStyle = i.checked ? color : '#fff'; c.fill(); c.strokeStyle = color; c.lineWidth = 1.5; c.stroke()
    if (!i.checked) continue
    c.beginPath(); c.moveTo(...p(4, 8.5)); c.lineTo(...p(6.8, 11.2)); c.lineTo(...p(12, 5)); c.strokeStyle = '#fff'; c.lineWidth = b.w / 8; c.lineCap = c.lineJoin = 'round'; c.stroke()
  }
}
function stamp(c: CanvasRenderingContext2D, el: HTMLElement, at: Ruler) {
  const b = at.to(el.getBoundingClientRect()), s = getComputedStyle(el), x = b.x + b.w / 2, y = b.y + b.h / 2
  c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, b.w / 2, 0, 7); c.fill()
  c.fillStyle = s.backgroundColor; c.beginPath(); c.arc(x, y, b.w / 2 - px(s.borderTopWidth), 0, 7); c.fill()
  c.fillStyle = '#fff'; c.font = `${s.fontWeight} ${getComputedStyle(el.querySelector('span') ?? el).fontSize} ${s.fontFamily}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(el.querySelector('span')?.textContent ?? '', x, y + 1)
}
function arrow(c: CanvasRenderingContext2D, el: Element, at: Ruler) {
  const b = at.to(el.getBoundingClientRect()), p = el.querySelector<SVGPathElement>('.shape')!
  c.save(); c.translate(b.x, b.y)
  const d = new Path2D(p.getAttribute('d')!)
  c.lineJoin = 'round'; c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke(d); c.fillStyle = getComputedStyle(p).fill; c.fill(d)
  c.restore()
}

function thread(c: CanvasRenderingContext2D, g: SVGGElement) {
  const pipe = g.querySelector<SVGPathElement>('.pipe')!, fade = g.parentNode!.querySelector('linearGradient')!
  const n = (k: string) => Number(fade.getAttribute(k))
  const paint = c.createLinearGradient(n('x1'), n('y1'), n('x2'), n('y2'))
  for (const s of q<SVGStopElement>(fade, 'stop')) paint.addColorStop(Number(s.getAttribute('offset')), s.getAttribute('stop-color')!)
  const on = g.classList.contains('on')
  c.save()
  c.globalAlpha = on ? 1 : 0.34
  c.strokeStyle = paint; c.lineWidth = 3; c.lineCap = 'round'
  c.stroke(new Path2D(pipe.getAttribute('d')!))
  c.restore()
  const t = g.querySelector<SVGTextElement>('.name')
  if (!t) return
  const s = getComputedStyle(t), text = t.textContent ?? ''
  c.save()
  c.font = `560 12.5px ${s.fontFamily}`
  if ('letterSpacing' in c) c.letterSpacing = '0px'
  c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = '#fff'; c.fillStyle = on ? '#4a5168' : '#7b8296'
  const spots = Array.from({ length: Math.min(text.length, t.getNumberOfChars()) }, (_, i) => ({ ch: text[i], p: t.getStartPositionOfChar(i), a: t.getRotationOfChar(i) * Math.PI / 180 }))
  for (const fill of [false, true]) for (const { ch, p, a } of spots) {
    c.save(); c.translate(p.x, p.y); c.rotate(a)
    fill ? c.fillText(ch, 0, 0) : c.strokeText(ch, 0, 0)
    c.restore()
  }
  c.restore()
}

function bead(c: CanvasRenderingContext2D, el: HTMLElement, at: Ruler, pics: Map<string, HTMLImageElement>) {
  for (const h of q<HTMLElement>(el, '.react-flow__handle')) {
    const b = at.to(h.getBoundingClientRect()), left = h.classList.contains('react-flow__handle-left')
    const x = left ? b.x + b.w - 11 - 15 : b.x + 11, y = b.y + b.h / 2 - 12, round = (r: number) => (left ? [r, 0, 0, r] : [0, r, r, 0])
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(x, y, 15, 28, round(12)); c.fill()
    c.fillStyle = getComputedStyle(h, '::after').backgroundColor; c.beginPath(); c.roundRect(x + 2, y + 2, 11, 24, round(10)); c.fill()
  }
  const img = el.querySelector<HTMLImageElement>('.ball > img')!, b = at.to(img.getBoundingClientRect())
  c.save()
  c.shadowColor = 'rgba(31, 37, 71, .18)'; c.shadowBlur = 6 * c.getTransform().a; c.shadowOffsetY = 3 * c.getTransform().a
  c.drawImage(pics.get(img.src) ?? img, b.x, b.y, b.w, b.h)
  c.restore()
  const mark = el.querySelector<HTMLElement>('.ball > em')
  if (mark) {
    const m = at.to(mark.getBoundingClientRect()), x = m.x + m.w / 2, y = m.y + m.h / 2
    const s = getComputedStyle(mark), line = px(s.borderTopWidth)
    c.fillStyle = s.borderTopColor; c.beginPath(); c.arc(x, y, m.w / 2, 0, 7); c.fill()
    c.fillStyle = s.backgroundColor; c.beginPath(); c.arc(x, y, m.w / 2 - line, 0, 7); c.fill()
    if (mark.matches('.set')) { c.strokeStyle = s.color; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, m.w / 2 + 0.75, 0, 7); c.stroke() }
    const icon = mark.querySelector('svg')
    if (icon) { const p = at.to(icon.getBoundingClientRect()); const pic = pics.get(icon.outerHTML); if (pic) c.drawImage(pic, p.x, p.y, p.w, p.h) }
    else { c.fillStyle = s.color; c.font = '800 14px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', x, y + 0.5) }
  }
  const name = el.querySelector<HTMLElement>('strong'), sum = el.querySelector<HTMLElement>('small')
  if (name) write(c, name, at, INK)
  if (sum) write(c, sum, at)
}

/** 그림에 들어갈 것을 모두 감싸는 상자 */
function bounds(root: Element, at: Ruler): Box {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
  const put = (x: Box, pad = 0) => { l = Math.min(l, x.x - pad); t = Math.min(t, x.y - pad); r = Math.max(r, x.x + x.w + pad); b = Math.max(b, x.y + x.h + pad) }
  for (const n of q(root, '.cnote, .stamp, .ball, .bead strong, .bead small')) put(at.to(n.getBoundingClientRect()))
  for (const p of q<SVGPathElement>(root, '.thread .pipe')) { const x = p.getBBox(); put({ x: x.x, y: x.y, w: x.width, h: x.height }, 20) }
  for (const a of q<SVGPathElement>(root, '.arrow .shape')) put(at.to(a.getBoundingClientRect()))
  return { x: l - 36, y: t - 36, w: r - l + 72, h: b - t + 72 }
}

const loaded = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })

export async function snapshot(range: Scope, title: string): Promise<Blob> {
  const root = document.querySelector('.canvas')!
  await document.fonts.ready
  // 배지 안의 작은 아이콘은 미리 그림으로 바꿔 두고, 아직 받지 못한 위젯 그림은 기다린다.
  const pics = new Map<string, HTMLImageElement>()
  await Promise.all([
    ...q<HTMLImageElement>(root, '.ball > img').map(i => i.decode().catch(() => undefined)),
    ...q<SVGElement>(root, '.ball em svg, .tiny svg').map(async i => { if (!pics.has(i.outerHTML)) try { pics.set(i.outerHTML, await loaded(`data:image/svg+xml,${encodeURIComponent(i.outerHTML.replaceAll('currentColor', getComputedStyle(i).color))}`)) } catch { /* 아이콘이 없어도 배지의 색은 남는다 */ } }),
  ])
  // 메모지의 서식 줄은 그림에 넣지 않는다. 재고 그리는 동안만 감추므로 화면은 깜빡이지 않는다.
  root.classList.add('plain')
  try { return draw(root, range, title, pics) } finally { root.classList.remove('plain') }
}
function draw(root: Element, range: Scope, title: string, pics: Map<string, HTMLImageElement>): Promise<Blob> {
  const at = ruler()
  const box = range === 'all' ? bounds(root, at) : at.to(root.querySelector('.react-flow')!.getBoundingClientRect())
  const want = range === 'all' ? 2 : 2 * at.zoom
  const scale = Math.min(want, Math.sqrt(MAX_PIXELS / (box.w * box.h)), MAX_SIDE / box.w, MAX_SIDE / box.h)
  const W = Math.round(box.w * scale), H = Math.round(box.h * scale), band = title ? Math.round(Math.min(110, Math.max(64, W * 0.05))) : 0
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H + band })
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H + band)
  c.save()
  c.beginPath(); c.rect(0, band, W, H); c.clip()
  c.setTransform(scale, 0, 0, scale, -box.x * scale, band - box.y * scale)
  const notes = q(root, '.cnote')
  for (const n of notes) if (n.matches('.k-area')) { plate(c, n, at); const tab = n.querySelector('.tab')!; if (tab.querySelector('.txt:not(.ph)')) { plate(c, tab, at); words(c, n, at) } }
  c.save(); c.strokeStyle = '#8a91a5'; c.lineWidth = 2.4; c.lineCap = 'round'; c.setLineDash([1, 7])
  for (const l of q<SVGPathElement>(root, '.ties .string')) c.stroke(new Path2D(l.getAttribute('d')!))
  c.restore()
  c.fillStyle = '#7d859b'
  for (const p of q<SVGCircleElement>(root, '.ties .pin')) { c.beginPath(); c.arc(p.cx.baseVal.value, p.cy.baseVal.value, 3.5, 0, 7); c.fill() }
  for (const g of q<SVGGElement>(root, '.thread')) thread(c, g)
  for (const n of notes) if (!n.matches('.k-area')) {
    if (!n.matches('.k-title')) plate(c, n, at)
    if (n.matches('.tiny')) { const i = n.querySelector('svg')!, pic = pics.get(i.outerHTML), b = at.to(i.getBoundingClientRect()); if (pic) c.drawImage(pic, b.x, b.y, b.w, b.h); continue }
    const mark = n.querySelector('em'), reply = n.querySelector('.reply')
    if (mark) {
      const b = at.to(mark.getBoundingClientRect())
      c.fillStyle = getComputedStyle(mark).backgroundColor; c.beginPath(); c.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, 0, 7); c.fill()
      c.fillStyle = '#fff'; c.font = '750 15px Pretendard, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', b.x + b.w / 2, b.y + b.h / 2 + 1)
    }
    if (reply) plate(c, reply, at)
    words(c, n, at)
    ticks(c, n, at)
  }
  for (const n of q<HTMLElement>(root, '.bead')) bead(c, n, at, pics)
  for (const a of q(root, '.arrow:not(svg)')) arrow(c, a, at)
  for (const s of q<HTMLElement>(root, '.stamp')) stamp(c, s, at)
  c.restore()
  if (band) {
    const size = band * 0.42
    c.font = `720 ${size}px ${getComputedStyle(document.documentElement).fontFamily}`
    if ('letterSpacing' in c) c.letterSpacing = '0px'
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = INK
    let t = title
    while (t.length > 1 && c.measureText(t).width > W - band) t = `${t.replace(/…$/, '').slice(0, -1)}…`
    c.fillText(t, band * 0.5, band * 0.56)
  }
  return new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다.'))), 'image/png'))
}
