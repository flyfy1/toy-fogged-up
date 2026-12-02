// Fogged Up / 起雾了: a fogged bus window at rush hour. Wipe it with a finger; the water you push aside runs down
// through what you drew; the fog grows back in forty seconds, thinner where fingers have been, which is how the last
// passenger's words show. The rules are model.ts; the street and the frame are scene.ts; strokes and water strokes.ts.
//
// Each frame (only when something changed): the sharp street; then the fogged street, the glass's speckle, cut to the
// grid's ceiling (91 x 174, scaled up smooth) and by the stroke layer (device resolution) at 0.95, laid over it; then
// the water layer (rims, droplets, trail beads) and the beads. Then the frame (gasket, wall), a separate canvas on top.
// A `?shot=` still is the real model driven by scripted strokes and run forward, not a painted picture.
import { CLEAR, DRY_S, Glass, RUN, STRIP, STOP_GAP, Water, type Bead, waterFor, busAt, ceilOf, haltTime, rng } from './model'
import { CAT_WIN, SCENE_H, SIGN, type SignText, bakeFogged, bakeFrame, bakeGlass, bakeSharp, signX } from './scene'
import { sound } from './sound'
import { type Seg, cap, dressTrail, dressWipe, drawBead, drawBody, drawWater, redraw, streaksFor } from './strokes'

const Q = new URLSearchParams(location.search)
const SHOT = Q.get('shot')
const SEED = Number(Q.get('seed')) || 1
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const HALT_Q = Math.max(0, Math.min(5, Math.floor(Number(Q.get('halt')) || 0)))
/** a still or reduced motion: the bus stands */
const HALT = HALT_Q || (SHOT || REDUCED ? 1 : 0)

export interface GameHooks {
  onReady(): void
  onFirst?(): void
  /** a stroke started wiping */
  onWipe?(): void
  /** a stroke ended: its length in px */
  onStroke?(len: number): void
  /** a knuckle on the glass */
  onTap?(x: number, y: number): void
  /** a bead reached the gasket (count this visit) */
  onSill?(n: number): void
  /** a stop's sign was read (more than 60% of it clear while on the glass) */
  onSign?(stop: number): void
  /** the cat's window is clear (stop 3) */
  onCat?(): void
  /** the bus stands at a stop (doors open) or pulls away (0) */
  onHalt?(stop: number): void
  /** a tap on the cat while its window is clear (count this visit) */
  onCatTap?(n: number): void
  /** more than 70% of the glass is clear */
  onAllClear?(): void
  /** the first drawing has fogged over (its mean F passed 0.6) */
  onFogBack?(): void
  /** 25 s after the first wipe, the last passenger's words are still not wiped over completely */
  onGhost?(): void
  /** a drip ran through something drawn less than 10 s ago */
  onDripThrough?(): void
}

export interface GameOpts {
  /** the last passenger's message ('\n' between lines) */
  message: string
  cjk: boolean
  signs: SignText
  notice: [string, string]
}

export interface GameApi {
  snapshot(): HTMLCanvasElement
  /** the share of the glass below F = 0.3 */
  clearShare(): number
  /** the cat's window on screen (CSS px), or null when the bus is not at stop 3 */
  catAt(): readonly [number, number] | null
  /** the middle of the glass (CSS px): where the event link after the driver's line shows */
  middle(): readonly [number, number]
  dispose(): void
}

interface Layout {
  W: number
  H: number
  dpr: number
  /** the glass, CSS px */
  gx: number
  gy: number
  gw: number
  gh: number
  /** scene px to CSS px */
  s: number
  cell: number
  brush: number
  desk: boolean
}

function layoutFor(W: number, H: number): Layout {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const desk = W > H && W >= 700
  if (desk) {
    const gx = Math.round(Math.max(24, W * 0.042))
    const gh = Math.round(H - Math.max(110, H * 0.155))
    return { W, H, dpr, gx, gy: 0, gw: W - 2 * gx, gh, s: gh / SCENE_H, cell: 5.2, brush: 24, desk }
  }
  const k = W / 390
  const gx = Math.round(14 * k)
  const gh = Math.round(H - 148 * k)
  return { W, H, dpr, gx, gy: 0, gw: W - 2 * gx, gh, s: gh / SCENE_H, cell: 4, brush: 18, desk }
}

/** the last passenger's message as coverage on the grid: the system's rounded sans, as a finger writes it */
function messageCover(text: string, L: Layout, gw: number, gh: number, cjk: boolean): Float32Array {
  const c = document.createElement('canvas')
  // drawn at twice the grid's resolution, then each cell takes the mean of its four
  c.width = gw * 2
  c.height = gh * 2
  const g = c.getContext('2d', { willReadFrequently: true })!
  const k = 2 / L.cell
  g.scale(k, k)
  // the box: spec x 60..330, y 440..610 on a 390 x 844 phone (the glass starts at x 14); desktop: lower middle
  // desktop: the window is bigger and its cells coarser, so the message is drawn bigger to read the same
  const z = L.desk ? 1.6 : 1
  const box = L.desk
    ? { x: L.gw / 2 - 300, y: L.gh * 0.63, w: 600, h: L.gh * 0.34 }
    : { x: (46 * L.gw) / 362, y: (440 * L.gh) / 696, w: (270 * L.gw) / 362, h: (170 * L.gh) / 696 }
  const lines = text.split('\n').filter(Boolean).slice(0, 2)
  const R = rng(SEED * 31 + 7)
  const font = (px: number) => `500 ${px}px ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "PingFang SC", "Hiragino Maru Gothic ProN", "Noto Sans SC", system-ui, sans-serif`
  const smile = 34 * z
  const lineH = (box.h - smile - 14) / lines.length
  let px = Math.min((cjk ? 66 : 58) * z, lineH * 0.92)
  g.font = font(px)
  const spacing = cjk ? 0.14 : 0.06
  const widthOf = (s: string) => [...s].reduce((a, ch) => a + g.measureText(ch).width + px * spacing, -px * spacing)
  while (lines.some((l) => widthOf(l) > box.w) && px > 18) {
    px -= 1
    g.font = font(px)
  }
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.fillStyle = '#fff'
  g.strokeStyle = '#fff'
  // a finger's line: the glyph thickened by a round stroke
  g.lineWidth = Math.max(2, px * (L.desk ? 0.09 : 0.05))
  g.textBaseline = 'middle'
  const total = lines.length * px * 1.12 + smile + 10
  let y = box.y + (box.h - total) / 2 + px * 0.56
  for (const l of lines) {
    let x = box.x + (box.w - widthOf(l)) / 2
    for (const ch of l) {
      const w = g.measureText(ch).width
      g.save()
      g.translate(x + w / 2 + (R() - 0.5) * px * 0.08, y + (R() - 0.5) * px * 0.1)
      g.rotate((R() - 0.5) * 0.16)
      g.strokeText(ch, -w / 2, 0)
      g.fillText(ch, -w / 2, 0)
      g.restore()
      x += w + px * spacing
    }
    y += px * 1.12
  }
  // a small smiley under it
  const cx = box.x + box.w / 2 + (R() - 0.5) * 16
  const cy = y - px * 0.56 + 10 + smile / 2
  g.lineWidth = 7 * z
  g.beginPath()
  g.arc(cx, cy, smile / 2, 0, Math.PI * 2)
  g.stroke()
  g.beginPath()
  g.arc(cx, cy + 1, smile * 0.27, 0.35, Math.PI - 0.35)
  g.stroke()
  g.lineWidth = 6 * z
  for (const ex of [-0.17, 0.17]) {
    g.beginPath()
    g.moveTo(cx + ex * smile, cy - smile * 0.13)
    g.lineTo(cx + ex * smile, cy - smile * 0.12)
    g.stroke()
  }
  const d = g.getImageData(0, 0, c.width, c.height).data
  const raw = new Float32Array(gw * gh)
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const a = (x: number, y: number) => d[((y * c.width + x) << 2) + 3]
      raw[j * gw + i] = Math.min(1, ((a(2 * i, 2 * j) + a(2 * i + 1, 2 * j) + a(2 * i, 2 * j + 1) + a(2 * i + 1, 2 * j + 1)) / (4 * 255)) * 1.2)
    }
  // a finger's line has no hard edge: soften by a cell
  const out = new Float32Array(gw * gh)
  for (let j = 1; j < gh - 1; j++)
    for (let i = 1; i < gw - 1; i++) {
      const k = j * gw + i
      out[k] = Math.min(1, raw[k] * 0.6 + (raw[k - 1] + raw[k + 1] + raw[k - gw] + raw[k + gw]) * 0.13)
    }
  return out
}

export function startGame(host: HTMLElement, hooks: GameHooks, opts: GameOpts): GameApi & { frameMs: number[] } {
  const L = layoutFor(innerWidth, innerHeight)
  const { dpr, gw, gh, s: S } = L
  const DW = Math.round(gw * dpr)
  const DH = Math.round(gh * dpr)
  const mk = (w = DW, h = DH) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }
  const main = mk()
  Object.assign(main.style, { position: 'fixed', left: `${L.gx}px`, top: `${L.gy}px`, width: `${gw}px`, height: `${gh}px`, touchAction: 'none' })
  const frameC = bakeFrame({ gx: L.gx, gy: L.gy, gw, gh, W: L.W, H: L.H }, dpr, opts.notice)
  Object.assign(frameC.style, { position: 'fixed', left: '0', top: '0', width: `${L.W}px`, height: `${L.H}px`, pointerEvents: 'none' })
  host.style.background = '#2C3138'
  host.append(main, frameC)
  const mg = main.getContext('2d', { alpha: false })!

  // ---- the street, baked: sharp at device resolution (at most 2), fogged at scene resolution
  const sharpK = S * dpr
  const { c: sharp, lights } = bakeSharp(sharpK, opts.signs)
  const fogK = Math.min(1, S)
  const fogged = bakeFogged(sharp, lights, fogK)
  const glassC = bakeGlass(gw, gh, dpr, SEED + 4)

  // ---- the grid
  const GW = Math.ceil(gw / L.cell)
  const GH = Math.ceil(gh / L.cell)
  const glass = new Glass(GW, GH, L.cell)
  glass.setMessage(messageCover(opts.message, L, GW, GH, opts.cjk))
  const ceilC = mk(GW, GH)
  const cg = ceilC.getContext('2d')!
  const ceilImg = cg.createImageData(GW, GH)
  const putCeil = () => {
    const d = ceilImg.data
    for (let i = 0; i < GW * GH; i++) d[(i << 2) + 3] = Math.round(255 * ceilOf(glass.G[i], glass.M[i]))
    cg.putImageData(ceilImg, 0, 0)
    glass.ceilDirty = false
    ceilAt = fogT
  }
  let ceilAt = 0

  // ---- stroke and water layers: the base (closed segments), and what is shown (the base plus the open ones)
  const fogL = mk()
  const fg = fogL.getContext('2d')!
  const sBase = mk()
  const wBase = mk()
  const sLive = mk()
  const wLive = mk()
  const sbg = sBase.getContext('2d')!
  const wbg = wBase.getContext('2d')!
  const slg = sLive.getContext('2d')!
  const wlg = wLive.getContext('2d')!
  for (const g of [sbg, wbg, slg, wlg]) g.scale(dpr, dpr)
  let segs: Seg[] = []
  const open = new Set<Seg>()

  const water = new Water(glass, gw, gh, rng(SEED * 13 + 1))
  const trailOf = new Map<number, Seg>()

  // ---- clocks
  let fogT = 0
  let busT = HALT && HALT !== 4 ? haltTime(HALT) : 0
  let bus = busAt(busT)
  if (HALT === 4) bus = { x: signX(4) + SIGN.w / 2 - gw / S / 2, v: 0, halt: 0 }
  let lastRedraw = 0
  let gridAcc = 0
  let ruleAcc = 0
  let dirty = true
  let sid = 0
  let sills = 0
  const readSigns = new Set<number>()
  let catSeen = false
  let lastHalt = -1
  // the once-a-visit rules
  let firstWipeT = -1
  const firstCells = new Set<number>()
  let fogBack = false
  let ghostDone = false
  let allClear = false
  let dripThrough = false
  let catTaps = 0
  /** the cat's tail flicking: seconds left */
  let flick = 0
  let lastLayersHadSegs = true
  let lastMoveT = 0
  let hush = 0

  // ---- strokes
  interface Cur {
    id: number
    seg: Seg | null
    m: number
    len: number
    lx: number
    ly: number
    /** recent points: x, y, length along the stroke */
    recent: number[]
    downT: number
    dx: number
    dy: number
    wiping: boolean
    pid: number
  }
  let cur: Cur | null = null
  const R = rng(SEED * 101 + 3)

  const newSeg = (kind: Seg['kind'], x: number, y: number, id: number, r: number): Seg => {
    const sg: Seg = { kind, t: fogT, pts: [x, y], sid: id, r, streaks: kind === 'wipe' ? streaksFor(id + SEED * 1000, r) : [], drops: [], rim: [], ended: false }
    segs.push(sg)
    open.add(sg)
    return sg
  }
  /** a segment is done: dress it, draw it once onto the base */
  const close = (sg: Seg, first = false) => {
    if (!open.has(sg)) return
    open.delete(sg)
    if (sg.kind === 'wipe') dressWipe(sg, Math.floor(R() * 1e9), first)
    else dressTrail(sg, R)
    if (sg.ended) cap(sg, sg.pts[sg.pts.length - 2], sg.pts[sg.pts.length - 1], R)
    const a = Math.exp(-(fogT - sg.t) / 22)
    drawBody(sbg, sg, a)
    drawWater(wbg, sg, a)
    dirty = true
  }

  const leaveBead = (m: number, c: Cur) => {
    // the lowest point of the last 40 px of the stroke; the water sits at the bottom of the wiped band
    let bx = c.lx
    let by = c.ly
    for (let i = 0; i < c.recent.length; i += 3) if (c.recent[i + 1] > by) ((bx = c.recent[i]), (by = c.recent[i + 1]))
    water.add(bx, Math.min(gh - 4, by + L.brush - 3), m)
    dirty = true
  }

  const wipeTo = (c: Cur, x: number, y: number) => {
    const d = Math.hypot(x - c.lx, y - c.ly)
    const n = Math.max(1, Math.ceil(d / 3))
    for (let i = 1; i <= n; i++) {
      const px = c.lx + ((x - c.lx) * i) / n
      const py = c.ly + ((y - c.ly) * i) / n
      const step = d / n
      glass.now = fogT
      c.m += waterFor(glass.wipe(px, py, L.brush), L.brush)
      if (c.id === 1) firstCells.add(Math.floor(py / L.cell) * GW + Math.floor(px / L.cell))
      c.len += step
      c.recent.push(px, py, c.len)
      while (c.recent.length > 3 && c.len - c.recent[2] > 40) c.recent.splice(0, 3)
      if (c.m >= RUN) {
        const keep = { ...c, lx: px, ly: py }
        leaveBead(c.m, keep)
        c.m = 0
      }
    }
    c.lx = x
    c.ly = y
    const sg = c.seg!
    const lx = sg.pts[sg.pts.length - 2]
    const ly = sg.pts[sg.pts.length - 1]
    if (Math.hypot(x - lx, y - ly) >= 2) sg.pts.push(x, y)
    if (fogT - sg.t >= 0.5) {
      const first = sg === firstSegOf.get(c.id)
      close(sg, first)
      c.seg = newSeg('wipe', x, y, c.id, L.brush)
    }
    dirty = true
  }
  const firstSegOf = new Map<number, Seg>()

  const begin = (x: number, y: number, t: number, pid = 0) => {
    cur = { id: ++sid, seg: null, m: 0, len: 0, lx: x, ly: y, recent: [], downT: t, dx: x, dy: y, wiping: false, pid }
  }
  const startWipe = (c: Cur) => {
    c.wiping = true
    c.seg = newSeg('wipe', c.dx, c.dy, c.id, L.brush)
    firstSegOf.set(c.id, c.seg)
    glass.now = fogT
    glass.wipe(c.dx, c.dy, L.brush)
    if (firstWipeT < 0) firstWipeT = fogT
    hooks.onWipe?.()
  }
  const move = (x: number, y: number, t: number) => {
    const c = cur
    if (!c) return
    if (!c.wiping) {
      if (Math.hypot(x - c.dx, y - c.dy) < 8 && t - c.downT < 200) return
      startWipe(c)
    }
    // the finger's voice follows its speed, and stops the instant it does
    const dt = Math.max(4, t - lastMoveT)
    const speed = lastMoveT ? (Math.hypot(x - c.lx, y - c.ly) / dt) * 1000 : 0
    lastMoveT = t
    if (!SHOT) {
      sound.wipe(speed)
      window.clearTimeout(hush)
      hush = window.setTimeout(() => sound.stop(), 70)
    }
    wipeTo(c, x, y)
  }
  const end = (x: number, y: number, t: number) => {
    const c = cur
    cur = null
    lastMoveT = 0
    sound.stop()
    if (!c) return
    if (!c.wiping) {
      if (t - c.downT <= 200) {
        // a tap on the cat (its window clear) flicks its tail; anywhere else it is a knuckle on the glass
        const cb = catBox()
        if (cb && x >= cb[0] - 12 && x <= cb[2] + 12 && y >= cb[1] - 12 && y <= cb[3] + 24 && glass.clearShare(cb[0], cb[1], cb[2], cb[3]) > 0.5) {
          flick = 0.7
          hooks.onCatTap?.(++catTaps)
        } else {
          water.tap(x, y)
          sound.knock()
          hooks.onTap?.(x, y)
        }
        dirty = true
        return
      }
      startWipe(c)
    }
    wipeTo(c, x, y)
    const sg = c.seg!
    sg.ended = true
    close(sg, sg === firstSegOf.get(c.id))
    firstSegOf.delete(c.id)
    if (c.m >= 0.4) leaveBead(c.m, c)
    hooks.onStroke?.(c.len)
  }

  // ---- water events: trails into segments
  const wev = {
    trail(b: Bead, _x0: number, _y0: number, x1: number, y1: number) {
      let sg = trailOf.get(b.id)
      if (!sg || !open.has(sg)) {
        sg = newSeg('trail', _x0, _y0, -b.id, 1.5)
        trailOf.set(b.id, sg)
      }
      const n = sg.pts.length
      if (Math.hypot(x1 - sg.pts[n - 2], y1 - sg.pts[n - 1]) >= 3) sg.pts.push(x1, y1)
      // through something a finger drew less than 10 s ago
      if (!dripThrough) {
        const i = Math.floor(x1 / L.cell)
        const j = Math.floor(y1 / L.cell)
        const tw = i >= 0 && j >= 0 && i < GW && j < GH ? glass.T[j * GW + i] : 0
        if (tw > 0 && fogT - tw < 10 && fogT - tw > 0.8) {
          dripThrough = true
          hooks.onDripThrough?.()
        }
      }
      if (fogT - sg.t >= 0.5) {
        close(sg)
        const nsg = newSeg('trail', x1, y1, -b.id, 1.5)
        trailOf.set(b.id, nsg)
      }
    },
    sill() {
      sills++
      sound.sill()
      hooks.onSill?.(sills)
    },
  }

  // ---- the rules, four times a second: signs, the cat
  const rules = () => {
    const x0 = bus.x
    for (let st = 1; st <= 5; st++) {
      if (readSigns.has(st)) continue
      // the sign's plate on the glass (glass px), allowing for the wrap
      for (const off of [0, STRIP, -STRIP]) {
        const sx = (signX(st) + off - x0) * S
        if (sx < 0 || sx + SIGN.w * S > gw) continue
        if (glass.clearShare(sx, SIGN.y * S, sx + SIGN.w * S, (SIGN.y + SIGN.h) * S) > 0.6) {
          readSigns.add(st)
          hooks.onSign?.(st)
        }
      }
    }
    if (!catSeen) {
      const at = catBox()
      if (at && glass.clearShare(at[0], at[1], at[2], at[3]) > 0.5) {
        catSeen = true
        hooks.onCat?.()
      }
    }
    if (firstWipeT < 0) return
    if (!allClear && glass.clearShare(0, 0, gw, gh) > 0.7) {
      allClear = true
      hooks.onAllClear?.()
    }
    if (!fogBack && !cur && firstCells.size > 6 && glass.meanF([...firstCells]) > 0.6) {
      fogBack = true
      hooks.onFogBack?.()
    }
    // 25 s after the first wipe: has any of the message not been wiped over?
    if (!ghostDone && fogT - firstWipeT >= 25) {
      ghostDone = true
      let n = 0
      let left = 0
      for (let i = 0; i < glass.M.length; i++)
        if (glass.M[i] > 0.25) {
          n++
          if (glass.G[i] < 0.5) left++
        }
      if (n && left / n > 0.15) hooks.onGhost?.()
    }
  }
  const catBox = () => {
    for (const off of [0, STRIP, -STRIP]) {
      const cx = (CAT_WIN.x + off - bus.x) * S
      if (cx >= 0 && cx + CAT_WIN.w * S <= gw) return [cx, CAT_WIN.y * S, cx + CAT_WIN.w * S, (CAT_WIN.y + CAT_WIN.h) * S] as const
    }
    return null
  }

  // ---- one step of the world
  const step = (dt: number) => {
    if (!HALT) {
      busT += dt
      const was = bus
      bus = busAt(busT)
      if (bus.x !== was.x) dirty = true
    }
    const halt = HALT ? (HALT === 4 ? 0 : HALT) : bus.halt
    if (halt !== lastHalt) {
      // the doors: open as it stops, close as it pulls away
      if (lastHalt >= 0 && !SHOT) {
        sound.doors()
        if (!first) sound.bus(!halt)
      }
      lastHalt = halt
      hooks.onHalt?.(halt)
    }
    if (flick > 0) {
      flick = Math.max(0, flick - dt)
      dirty = true
    }
    // the doors are open: cold air, the fog's clock runs double
    const fogDt = dt * (halt && !HALT_Q && !SHOT ? 2 : 1)
    fogT += fogDt
    gridAcc += fogDt
    if (gridAcc >= 0.1 || cur?.wiping) {
      glass.step(gridAcc)
      gridAcc = 0
    }
    if (water.beads.length) {
      const n0 = water.beads.length
      water.step(dt, wev, REDUCED)
      // only moving or shaking beads need a frame; a resting one is redrawn with the layers, twice a second
      if (water.beads.length !== n0) dirty = true
      for (const b of water.beads) if (b.running || b.shake) dirty = true
      // a bead that stopped closes its trail
      for (const [id, sg] of trailOf) {
        const b = water.beads.find((x) => x.id === id)
        if (!b || !b.running) {
          close(sg)
          trailOf.delete(id)
        }
      }
    } else if (trailOf.size) {
      for (const sg of trailOf.values()) close(sg)
      trailOf.clear()
    }
    ruleAcc += dt
    if (ruleAcc >= 0.25) {
      ruleAcc = 0
      rules()
    }
    if (fogT - lastRedraw >= 0.5) {
      lastRedraw = fogT
      segs = segs.filter((sg) => open.has(sg) || fogT - sg.t <= 110)
      // with no strokes on the glass the layers are already empty: nothing to redraw (one last clear when the
      // last segment goes)
      if (segs.length || lastLayersHadSegs) {
        redraw(sbg, wbg, segs.filter((sg) => !open.has(sg)), fogT, gw, gh)
        lastLayersHadSegs = segs.length > 0
        dirty = true
      }
      // the slow things: the ceiling (the glass forgetting a finger), a resting bead drying
      // (the ceiling only every 2 s: it moves by a fraction of a percent)
      if ((glass.ceilDirty && fogT - ceilAt >= 2) || water.beads.some((b) => !b.running && b.dry > DRY_S - 6)) dirty = true
    }
  }

  // ---- draw
  const strip = (g: CanvasRenderingContext2D, src: HTMLCanvasElement, k: number) => {
    // the glass shows scene x from bus.x to bus.x + gw / S, wrapping at STRIP
    const vw = gw / S
    let x = ((bus.x % STRIP) + STRIP) % STRIP
    let dx = 0
    while (dx < DW - 0.5) {
      const w = Math.min(vw - (dx / DW) * vw, STRIP - x)
      const dw = (w / vw) * DW
      g.drawImage(src, x * k, 0, w * k, SCENE_H * k, dx, 0, dw, DH)
      dx += dw
      x = 0
    }
  }
  const render = () => {
    if (glass.ceilDirty && (cur?.wiping || trailOf.size || SHOT || fogT - ceilAt >= 0.5)) putCeil()
    // the shown layers: the base plus the open segments
    let sl: HTMLCanvasElement = sBase
    let wl: HTMLCanvasElement = wBase
    if (open.size) {
      for (const [g, base] of [
        [slg, sBase],
        [wlg, wBase],
      ] as const) {
        g.save()
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.globalCompositeOperation = 'copy'
        g.drawImage(base, 0, 0)
        g.restore()
      }
      for (const sg of open) {
        const a = Math.exp(-(fogT - sg.t) / 22)
        drawBody(slg, sg, a)
        drawWater(wlg, sg, a)
      }
      sl = sLive
      wl = wLive
    }
    // the sharp street
    strip(mg, sharp, sharpK)
    // the fogged street and the glass's speckle, cut to the ceiling and by the strokes
    fg.globalCompositeOperation = 'source-over'
    fg.globalAlpha = 1
    strip(fg, fogged, fogK)
    fg.drawImage(glassC, 0, 0)
    fg.globalCompositeOperation = 'destination-in'
    fg.imageSmoothingEnabled = true
    fg.drawImage(ceilC, 0, 0, GW * L.cell * dpr, GH * L.cell * dpr)
    fg.globalCompositeOperation = 'destination-out'
    fg.globalAlpha = 0.95
    fg.drawImage(sl, 0, 0)
    fg.globalCompositeOperation = 'source-over'
    fg.globalAlpha = 1
    mg.drawImage(fogL, 0, 0)
    mg.drawImage(wl, 0, 0)
    // the beads, and the line of water along the bottom
    mg.save()
    mg.scale(dpr, dpr)
    for (const b of water.beads) {
      const sh = b.shake > 0 ? Math.sin(b.shake * 90) * 0.8 : 0
      const fade = b.running ? 1 : Math.max(0, 1 - Math.max(0, b.dry - 14) / 6)
      drawBead(mg, b.x + sh, b.y, b.m, b.running, fade)
    }
    for (const sb of water.sill) drawBead(mg, sb.x, gh - sb.r * 0.9 - 0.5, sb.r / 2.2, false)
    // the cat's tail flicks: the tip swings out and back below the sill
    const cb = flick > 0 ? catBox() : null
    if (cb) {
      const k = flick / 0.7
      const sw = Math.sin((1 - k) * Math.PI * 3) * k * 9 * S
      const tx = cb[0] + 13 * S
      const ty = cb[3] + 10 * S
      mg.strokeStyle = '#07090D'
      mg.lineCap = 'round'
      mg.lineWidth = 3.2 * S
      mg.beginPath()
      mg.moveTo(tx, ty)
      mg.quadraticCurveTo(tx + sw * 0.4, ty + 6 * S, tx + sw, ty + 9 * S)
      mg.stroke()
    }
    mg.restore()
    dirty = false
    renders++
  }
  let renders = 0

  // ---- input
  const toGlass = (e: PointerEvent) => [e.clientX - L.gx, e.clientY - L.gy] as const
  let first = true
  const onDown = (e: PointerEvent) => {
    if (cur || (e.pointerType === 'mouse' && e.button !== 0)) return
    main.setPointerCapture?.(e.pointerId)
    const [x, y] = toGlass(e)
    begin(x, y, performance.now(), e.pointerId)
    sound.unlock()
    if (first) {
      first = false
      sound.bus(bus.v > 0)
      hooks.onFirst?.()
    }
  }
  const onMove = (e: PointerEvent) => {
    if (!cur || e.pointerId !== cur.pid) return
    const evs = (e as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] }).getCoalescedEvents?.() ?? [e]
    for (const ev of evs.length ? evs : [e]) {
      const [x, y] = toGlass(ev)
      move(x, y, performance.now())
    }
  }
  const onUp = (e: PointerEvent) => {
    if (!cur || e.pointerId !== cur.pid) return
    const [x, y] = toGlass(e)
    end(x, y, performance.now())
  }
  main.addEventListener('pointerdown', onDown)
  main.addEventListener('pointermove', onMove)
  main.addEventListener('pointerup', onUp)
  main.addEventListener('pointercancel', onUp)

  // ---- the loop
  const frameMs: number[] = []
  let raf = 0
  let last = performance.now()
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const t0 = performance.now()
    step(dt)
    if (dirty) render()
    frameMs.push(performance.now() - t0)
    if (frameMs.length > 600) frameMs.splice(0, 300)
    raf = requestAnimationFrame(tick)
  }

  // ---- the scripted stills
  const sim = (secs: number) => {
    let t = 0
    while (t < secs - 1e-9) {
      const dt = water.beads.some((b) => b.running) || open.size ? 1 / 60 : Math.min(1, secs - t)
      step(dt)
      t += dt
    }
  }
  /** a finger along a path of points (glass px, in 390 x 844 terms), over `dur` seconds, at 60 Hz */
  const drag = (pts: [number, number][], dur: number) => {
    const sx = gw / 362
    const sy = gh / 696
    const P = pts.map(([x, y]) => [x * sx, y * sy] as const)
    const lens = [0]
    for (let i = 1; i < P.length; i++) lens.push(lens[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
    const total = lens[lens.length - 1]
    const at = (u: number) => {
      const d = u * total
      let i = 1
      while (i < lens.length - 1 && lens[i] < d) i++
      const k = (d - lens[i - 1]) / (lens[i] - lens[i - 1] || 1)
      return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k] as const
    }
    let ms = 0
    begin(P[0][0], P[0][1], ms)
    const n = Math.max(2, Math.round(dur * 60))
    for (let i = 1; i <= n; i++) {
      ms += 1000 / 60
      const [x, y] = at(i / n)
      if (i < n) move(x, y, ms)
      else end(x, y, ms)
      step(1 / 60)
    }
  }
  const curve = (f: (u: number) => [number, number], n = 80) => Array.from({ length: n + 1 }, (_, i) => f(i / n))
  const zig = (x0: number, x1: number, y0: number, y1: number, gap: number) => {
    const p: [number, number][] = []
    let left = true
    for (let y = y0; y <= y1; y += gap) {
      p.push([left ? x0 : x1, y])
      p.push([left ? x1 : x0, y + gap * 0.3])
      left = !left
    }
    return p
  }
  const heart = (cx: number, cy: number, s: number) =>
    curve((u) => {
      const t = Math.PI * 2 * u + Math.PI
      return [cx + s * 16 * Math.pow(Math.sin(t), 3) / 16, cy - (s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16]
    }, 120)

  const script = () => {
    switch (SHOT) {
      case 'stroke':
        // one S across the middle, ending at its lowest point, where its water sits
        drag(curve((u) => [52 + 262 * u, 330 + 62 * Math.sin(Math.PI * 2 * 1.25 * u)]), 1.3)
        sim(0.4)
        break
      case 'drips':
        // three long strokes; the water each gathers runs down from where it filled
        drag([[36, 96], [328, 112], [40, 158], [326, 172], [44, 218]], 1.5)
        drag([[330, 300], [36, 318], [324, 366]], 1)
        drag([[34, 452], [330, 466], [40, 514], [300, 530]], 1.3)
        sim(2.2)
        break
      case 'sign':
        // the plate: x 186..316 standing at a stop; for ?halt=4 it is held mid-glass
        if (HALT === 4) drag(zig(110, 252, 250, 332, 13), 1.6)
        else drag(zig(180, 322, 250, 332, 13), 1.6)
        sim(0.6)
        break
      case 'cat':
        drag(zig(64, 150, 258, 334, 12), 1.2)
        sim(0.6)
        break
      case 'ghost':
      case 'ghost2':
        drag(heart(181, 520, 92), 1.6)
        sim(SHOT === 'ghost' ? 60 : 480)
        break
      case 'clear':
        drag(zig(4, 358, 4, 700, 26), 6)
        sim(1.2)
        break
      case 'og':
        // the right half: a wiped wave over the stop sign, and a drip
        drag(curve((u) => [190 + 160 * u, 300 + 40 * Math.sin(Math.PI * 2.5 * u)]), 1.2)
        sim(1.5)
        break
      case 'card':
        drag(heart(181, 300, 70), 1.4)
        drag(curve((u) => [60 + 250 * u, 470 + 30 * Math.sin(Math.PI * 4 * u)]), 1)
        sim(0.6)
        break
    }
    // the layers as they stand
    redraw(sbg, wbg, segs.filter((sg) => !open.has(sg)), fogT, gw, gh)
    rules()
  }

  if (SHOT) {
    script()
    render()
  } else {
    render()
    raf = requestAnimationFrame(tick)
  }
  requestAnimationFrame(() => requestAnimationFrame(() => hooks.onReady()))

  const api = {
    frameMs,
    snapshot() {
      const c = document.createElement('canvas')
      c.width = Math.round(L.W * dpr)
      c.height = Math.round(L.H * dpr)
      const g = c.getContext('2d')!
      g.drawImage(main, L.gx * dpr, L.gy * dpr)
      g.drawImage(frameC, 0, 0)
      return c
    },
    clearShare: () => glass.clearShare(0, 0, gw, gh),
    middle: () => [L.gx + gw / 2, L.gy + gh * 0.45] as const,
    catAt() {
      const b = catBox()
      return b ? ([L.gx + (b[0] + b[2]) / 2, L.gy + (b[1] + b[3]) / 2] as const) : null
    },
    dispose() {
      cancelAnimationFrame(raf)
      main.removeEventListener('pointerdown', onDown)
      main.removeEventListener('pointermove', onMove)
      main.removeEventListener('pointerup', onUp)
      main.removeEventListener('pointercancel', onUp)
      main.remove()
      frameC.remove()
    },
  }
  // for the perf script and the console
  ;(window as unknown as { __fog?: unknown }).__fog = {
    frameMs,
    begin: (x: number, y: number) => begin(x, y, performance.now()),
    move: (x: number, y: number) => move(x, y, performance.now()),
    end: (x: number, y: number) => end(x, y, performance.now()),
    beads: () => water.beads.length,
    list: () => water.beads.map((b) => [Math.round(b.x), Math.round(b.y), +b.m.toFixed(2), b.running]),
    sill: () => water.sill.length,
    running: () => water.running(),
    segs: () => segs.length,
    renders: () => renders,
    addBead: (x: number, y: number, m: number) => water.add(x, y, m),
    clear: CLEAR,
    gap: STOP_GAP,
  }
  return api
}
