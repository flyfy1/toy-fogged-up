// Fogged Up: the narrow things, at device resolution (spec section 3, "the stroke layer").
//
// A wiped stroke is kept as short segments (a new one every 0.5 s), each with the fog clock's time at its birth. Two
// canvases the size of the glass are drawn from the list, never faded in place:
//  - the stroke layer, an alpha mask: each segment's body (36 px, round caps, a soft edge) at exp(-age / 22), with the
//    finger's streaks taken back out of it along the stroke, and the drips' 3 px trails. The fog is cut by it.
//  - the water layer, drawn over the fog: the rim of pushed-aside water along each stroke's lower side and ends
//    (short beads, lighter than the fog), a few larger droplets left inside the stroke, and the little beads a drip
//    leaves on its trail. Each newer segment first clears the older water under it.
import { rng, segAlpha } from './model'

export interface Seg {
  kind: 'wipe' | 'trail'
  /** fog-clock time of birth */
  t: number
  /** x, y pairs, glass CSS px; a wipe segment starts at the previous segment's last point */
  pts: number[]
  /** the stroke it belongs to */
  sid: number
  /** brush radius (wipe) */
  r: number
  /** the stroke's streaks: offsets across the brush (px), widths, strengths */
  streaks: { o: number; w: number; a: number }[]
  /** droplets left inside the stroke (x, y, radius) */
  drops: number[]
  /** the rim beads along the lower side, and the caps (x, y, radius) */
  rim: number[]
  /** the stroke ended here: a cap of beads at the last point */
  ended: boolean
}

export function streaksFor(sid: number, r: number) {
  const R = rng(sid * 7919 + 11)
  const out: { o: number; w: number; a: number }[] = []
  const n = 7 + Math.floor(R() * 5)
  for (let i = 0; i < n; i++) out.push({ o: (R() * 2 - 1) * (r - 4), w: 0.6 + R() * 1.4, a: 0.06 + R() * 0.1 })
  return out
}

/** offset a polyline sideways by d (positive: to the left of the direction of travel, in screen coordinates) */
function offsetPath(pts: number[], d: number, out: number[] = []) {
  out.length = 0
  const n = pts.length / 2
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(n - 1, i + 1)
    let dx = pts[b * 2] - pts[a * 2]
    let dy = pts[b * 2 + 1] - pts[a * 2 + 1]
    const l = Math.hypot(dx, dy) || 1
    dx /= l
    dy /= l
    out.push(pts[i * 2] - dy * d, pts[i * 2 + 1] + dx * d)
  }
  return out
}

/** place the water details of a wipe segment once (so a redraw draws the same beads) */
export function dressWipe(s: Seg, seed: number, start: boolean) {
  const R = rng(seed)
  const { pts, r } = s
  const n = pts.length / 2
  // the rim: along the side of the stroke that faces down; on a steep stroke, both sides, sparser
  for (let i = 1; i < n; i++) {
    const x0 = pts[i * 2 - 2]
    const y0 = pts[i * 2 - 1]
    const x1 = pts[i * 2]
    const y1 = pts[i * 2 + 1]
    const len = Math.hypot(x1 - x0, y1 - y0)
    if (len < 0.01) continue
    const nx = -(y1 - y0) / len
    const ny = (x1 - x0) / len
    // the downward normal
    const sd = ny >= 0 ? 1 : -1
    const down = Math.abs(ny)
    for (let u = R() * 2.5; u < len; u += 2.2 + R() * 3.2) {
      const px = x0 + ((x1 - x0) * u) / len
      const py = y0 + ((y1 - y0) * u) / len
      for (const side of down > 0.35 ? [sd] : [1, -1]) {
        if (down <= 0.35 && R() < 0.45) continue
        const d = r + 0.8 + R() * 1.6
        // water gathers more on the lower side, and toward the bottom of the stroke the beads are bigger
        const rad = (0.55 + R() * 0.75) * (down > 0.35 ? 1 : 0.8)
        s.rim.push(px + nx * d * side, py + ny * d * side, rad)
      }
    }
    // droplets left inside: about one per 22 px
    for (let u = R() * 22; u < len; u += 14 + R() * 20) {
      const px = x0 + ((x1 - x0) * u) / len
      const py = y0 + ((y1 - y0) * u) / len
      const o = (R() * 2 - 1) * (r - 5)
      s.drops.push(px + nx * o, py + ny * o, 1 + R() * 1)
    }
  }
  if (start) cap(s, pts[0], pts[1], R)
  // a fast stroke can cross its own rim within one segment (a zigzag): the water there was wiped again
  s.rim = s.rim.length ? dropInside(s.rim, pts, r - 1) : s.rim
}

/** remove the (x, y, r) triples that lie within d of the polyline */
function dropInside(list: number[], pts: number[], d: number) {
  const out: number[] = []
  const d2 = d * d
  for (let i = 0; i < list.length; i += 3) {
    const x = list[i]
    const y = list[i + 1]
    let inside = false
    for (let j = 0; j + 3 < pts.length && !inside; j += 2) {
      const ax = pts[j]
      const ay = pts[j + 1]
      const bx = pts[j + 2]
      const by = pts[j + 3]
      const vx = bx - ax
      const vy = by - ay
      const l2 = vx * vx + vy * vy || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2))
      const ex = ax + vx * t - x
      const ey = ay + vy * t - y
      if (ex * ex + ey * ey < d2) inside = true
    }
    if (!inside) out.push(list[i], list[i + 1], list[i + 2])
  }
  return out
}

/** the water pushed round the end of a stroke: an arc of beads on the lower half, a little wider */
export function cap(s: Seg, x: number, y: number, R: () => number = Math.random) {
  for (let a = -0.25; a < Math.PI + 0.25; a += 0.13 + R() * 0.12) {
    const d = s.r + 0.8 + R() * 1.8
    s.rim.push(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.6 + R() * 0.9 * (0.6 + 0.4 * Math.sin(Math.max(0, a))))
  }
}

/** the beads a running drip leaves on its trail, every 10 to 20 px */
export function dressTrail(s: Seg, R: () => number) {
  const { pts } = s
  let next = 4 + R() * 10
  let run = 0
  for (let i = 1; i < pts.length / 2; i++) {
    run += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1])
    while (run >= next) {
      s.drops.push(pts[i * 2] + (R() - 0.5) * 1.2, pts[i * 2 + 1], 0.7 + R() * 0.8)
      next += 10 + R() * 10
    }
  }
}

const path = (g: CanvasRenderingContext2D, pts: number[]) => {
  g.beginPath()
  g.moveTo(pts[0], pts[1])
  if (pts.length === 2) g.lineTo(pts[0] + 0.01, pts[1])
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
}

const tmp: number[] = []

/** one segment's body into the stroke layer (source-over), then its streaks taken out */
export function drawBody(g: CanvasRenderingContext2D, s: Seg, a: number) {
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = '#000'
  if (s.kind === 'trail') {
    path(g, s.pts)
    g.globalAlpha = a * 0.35
    g.lineWidth = 4.6
    g.stroke()
    g.globalAlpha = a
    g.lineWidth = 2.6
    g.stroke()
    g.globalAlpha = 1
    return
  }
  // a 36 px line with a 6 px soft edge: three passes, narrowing
  path(g, s.pts)
  const w = s.r * 2
  g.globalAlpha = a * 0.35
  g.lineWidth = w
  g.stroke()
  g.globalAlpha = a * 0.6
  g.lineWidth = w - 3
  g.stroke()
  g.globalAlpha = a
  g.lineWidth = w - 6
  g.stroke()
  // the streaks: fine lines along the stroke where some of the veil stays
  g.globalCompositeOperation = 'destination-out'
  for (const k of s.streaks) {
    offsetPath(s.pts, k.o, tmp)
    path(g, tmp)
    g.globalAlpha = k.a
    g.lineWidth = k.w
    g.stroke()
  }
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
}

/** one segment's water into the water layer: clear the older water under it, then its rim, droplets and beads */
export function drawWater(g: CanvasRenderingContext2D, s: Seg, a: number) {
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.globalCompositeOperation = 'destination-out'
  path(g, s.pts)
  g.strokeStyle = '#000'
  g.lineWidth = s.kind === 'trail' ? 3 : s.r * 2 - 4
  g.stroke()
  g.globalCompositeOperation = 'source-over'
  if (a < 0.02) return
  const { rim, drops } = s
  // rim beads: a light body, a brighter dot at the top left, a dark edge underneath
  for (let i = 0; i < rim.length; i += 3) {
    const x = rim[i]
    const y = rim[i + 1]
    const r = rim[i + 2]
    g.globalAlpha = a
    g.fillStyle = 'rgba(20,28,40,0.32)'
    g.beginPath()
    g.arc(x, y + r * 0.35, r * 1.05, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,0.35)'
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
    if (r > 0.9) {
      g.fillStyle = 'rgba(255,255,255,0.7)'
      g.fillRect(x - r * 0.5, y - r * 0.55, 0.6, 0.6)
    }
  }
  // a trail's beads: small, mostly light, a faint shade under each
  if (s.kind === 'trail') {
    for (let i = 0; i < drops.length; i += 3) {
      const x = drops[i]
      const y = drops[i + 1]
      const r = drops[i + 2]
      g.globalAlpha = a
      g.fillStyle = 'rgba(8,12,20,0.28)'
      g.beginPath()
      g.arc(x, y + r * 0.45, r * 0.9, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = 'rgba(225,235,245,0.4)'
      g.beginPath()
      g.arc(x, y, r * 0.85, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = 'rgba(255,255,255,0.8)'
      g.fillRect(x - r * 0.4, y - r * 0.5, 0.6, 0.6)
    }
    g.globalAlpha = 1
    return
  }
  // droplets: a light dot at the top and a dark crescent below
  for (let i = 0; i < drops.length; i += 3) {
    const x = drops[i]
    const y = drops[i + 1]
    const r = drops[i + 2]
    g.globalAlpha = a
    g.fillStyle = 'rgba(8,12,20,0.45)'
    g.beginPath()
    g.arc(x, y + r * 0.2, r, 0.1, Math.PI - 0.1)
    g.fill()
    g.fillStyle = 'rgba(210,225,240,0.16)'
    g.beginPath()
    g.arc(x, y, r * 0.9, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,0.75)'
    g.beginPath()
    g.arc(x - r * 0.3, y - r * 0.4, Math.max(0.45, r * 0.32), 0, Math.PI * 2)
    g.fill()
  }
  g.globalAlpha = 1
}

/** redraw both layers from the list; returns the segments still worth keeping (younger than 110 s) */
export function redraw(sl: CanvasRenderingContext2D, wl: CanvasRenderingContext2D, segs: Seg[], now: number, w: number, h: number) {
  sl.clearRect(0, 0, w, h)
  wl.clearRect(0, 0, w, h)
  const keep: Seg[] = []
  for (const s of segs) {
    const age = now - s.t
    if (age > 110) continue
    keep.push(s)
    const a = segAlpha(age)
    drawBody(sl, s, a)
    drawWater(wl, s, a)
  }
  return keep
}

/** a running or resting bead of water: 5 x 7 px when full; a light dot at the top left and a dark lower edge */
export function drawBead(g: CanvasRenderingContext2D, x: number, y: number, m: number, running: boolean, alpha = 1) {
  const s = Math.max(0.6, Math.min(1.5, 0.6 + 0.5 * m))
  const rx = 2.6 * s
  const ry = (running ? 3.6 : 3) * s
  g.globalAlpha = alpha
  // the body: clear water, so darker than the fog round it, with a soft shadow below
  g.fillStyle = 'rgba(6,10,18,0.3)'
  g.beginPath()
  g.ellipse(x, y + ry * 0.4, rx * 1.1, ry, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = 'rgba(10,16,28,0.42)'
  g.beginPath()
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  g.fill()
  // a pale rim on the upper side, where the light comes through the edge of the drop
  g.strokeStyle = 'rgba(225,235,245,0.45)'
  g.lineWidth = Math.max(0.5, rx * 0.2)
  g.beginPath()
  g.ellipse(x, y, rx * 0.9, ry * 0.9, 0, Math.PI + 0.3, Math.PI * 2 - 0.3)
  g.stroke()
  // the dark crescent at the bottom edge
  g.strokeStyle = 'rgba(2,4,8,0.7)'
  g.lineWidth = Math.max(0.7, rx * 0.36)
  g.beginPath()
  g.ellipse(x, y, rx * 0.86, ry * 0.86, 0, 0.2, Math.PI - 0.2)
  g.stroke()
  // the light: a bright dot at the top left, and a faint glint low right
  g.fillStyle = 'rgba(255,255,255,0.92)'
  g.beginPath()
  g.ellipse(x - rx * 0.38, y - ry * 0.42, Math.max(0.55, rx * 0.3), Math.max(0.65, ry * 0.26), -0.4, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = 'rgba(255,240,220,0.35)'
  g.beginPath()
  g.arc(x + rx * 0.35, y + ry * 0.45, Math.max(0.4, rx * 0.18), 0, Math.PI * 2)
  g.fill()
  g.globalAlpha = 1
}
