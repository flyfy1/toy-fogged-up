// Fogged Up / 起雾了: the rules of the glass, with no drawing in them (spec section 3).
//
// The grid (4 px cells on a phone, 91 x 174) holds three fields: F, the fog (0..1); G, the glass's memory of this
// visit's fingers (0..1, fades over 240 s); M, the last passenger's message (0..1 coverage, never changed in play).
// F grows back toward ceil = 1 - 0.18 max(G, M) with a 22 s time constant; the step is the exact exponential, so any
// dt gives the same answer and a still can run the model forward eight minutes in a few large steps.
// Water: a stroke gathers water as it clears fog; a bead is left where it gathers enough, and a full bead runs down,
// cutting a thin trail. The drip numbers are starting values (spec: untested), tuned by eye.

export const TAU_F = 22
export const TAU_G = 240
/** how much thinner the fog grows back where a finger (G) or the message (M) has been */
export const GHOST = 0.18
/** the last passenger's message is fainter than a fresh finger mark (lead's gate, 2026-12-03: 0.58 of the spec's
 *  strength, so a first-time viewer notices it a second late): it rests at 1 - 0.18 x 0.58 = 0.90 */
export const MESSAGE = 0.58
/** a wipe leaves the fog at this */
export const WIPED = 0.06
/** the fog at which a patch counts as clear (signs, the cat, "all clear") */
export const CLEAR = 0.3

/** seconds for fog to grow from f0 to f under a fixed ceiling (the closed form of dF/dt = (ceil - F) / 22) */
export const regrowTime = (ceil: number, f0: number, f: number) => TAU_F * Math.log((ceil - f0) / (ceil - f))
export const ceilOf = (g: number, m: number) => 1 - GHOST * Math.max(g, m)
/** the alpha of a stroke-layer segment of age t: the same law, as a fraction still clear */
export const segAlpha = (age: number) => Math.exp(-age / TAU_F)

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Glass {
  readonly F: Float32Array
  readonly G: Float32Array
  readonly M: Float32Array
  /** set when the ceiling (G or M) changed since the last read: the ceiling image needs a putImageData */
  ceilDirty = true
  readonly gw: number
  readonly gh: number
  /** cell size, CSS px */
  readonly cell: number
  constructor(gw: number, gh: number, cell: number) {
    this.gw = gw
    this.gh = gh
    this.cell = cell
    const n = gw * gh
    this.F = new Float32Array(n).fill(1)
    this.G = new Float32Array(n)
    this.M = new Float32Array(n)
    this.T = new Float32Array(n)
  }

  /** the message at load: M from a coverage mask (0..1 per cell), at MESSAGE strength; F starts at the ceiling there */
  setMessage(cover: ArrayLike<number>) {
    for (let i = 0; i < this.M.length; i++) {
      this.M[i] = cover[i] * MESSAGE
      this.F[i] = Math.min(this.F[i], ceilOf(this.G[i], this.M[i]))
    }
    this.ceilDirty = true
  }

  /** regrowth and fading; `fogDt` already includes the doors' double speed */
  step(fogDt: number) {
    if (fogDt <= 0) return
    const kf = Math.exp(-fogDt / TAU_F)
    const kg = Math.exp(-fogDt / TAU_G)
    const { F, G, M } = this
    let any = false
    for (let i = 0; i < F.length; i++) {
      const g = G[i]
      if (g > 0) {
        G[i] = g * kg < 0.002 ? 0 : g * kg
        any = true
      }
      const c = 1 - GHOST * (G[i] > M[i] ? G[i] : M[i])
      F[i] = c - (c - F[i]) * kf
    }
    // the ceiling changes only while the glass remembers a finger
    if (any) this.ceilDirty = true
  }

  /** when each cell was last wiped by a finger (the caller's clock; 0: never) */
  readonly T: Float32Array
  /** the clock wipe() stamps into T */
  now = 0

  /** a round brush at (x, y), radius r (glass CSS px). Returns the fog removed, summed over the cells (times cell²,
   *  the area of fog cleared in px²). */
  wipe(x: number, y: number, r: number): number {
    const { cell, gw, gh, F, G } = this
    const c0 = Math.max(0, Math.floor((x - r) / cell))
    const c1 = Math.min(gw - 1, Math.floor((x + r) / cell))
    const r0 = Math.max(0, Math.floor((y - r) / cell))
    const r1 = Math.min(gh - 1, Math.floor((y + r) / cell))
    let removed = 0
    for (let j = r0; j <= r1; j++) {
      const cy = (j + 0.5) * cell - y
      for (let i = c0; i <= c1; i++) {
        const cx = (i + 0.5) * cell - x
        if (cx * cx + cy * cy > r * r) continue
        const k = j * gw + i
        this.T[k] = this.now
        if (F[k] > WIPED) {
          removed += F[k] - WIPED
          F[k] = WIPED
        }
        if (G[k] < 1) {
          G[k] = 1
          this.ceilDirty = true
        }
      }
    }
    return removed * cell * cell
  }

  /** a running bead crossing (x, y): the cell's fog drops by 0.3 and the glass remembers it */
  trail(x: number, y: number) {
    const i = Math.floor(x / this.cell)
    const j = Math.floor(y / this.cell)
    if (i < 0 || j < 0 || i >= this.gw || j >= this.gh) return
    const k = j * this.gw + i
    this.F[k] = Math.max(WIPED, this.F[k] - 0.3)
    if (this.G[k] < 1) {
      this.G[k] = 1
      this.ceilDirty = true
    }
  }

  fogAt(x: number, y: number) {
    const i = Math.min(this.gw - 1, Math.max(0, Math.floor(x / this.cell)))
    const j = Math.min(this.gh - 1, Math.max(0, Math.floor(y / this.cell)))
    return this.F[j * this.gw + i]
  }

  /** the share of a rectangle (glass CSS px) below `CLEAR` */
  clearShare(x0: number, y0: number, x1: number, y1: number): number {
    const { cell, gw, gh, F } = this
    const c0 = Math.max(0, Math.floor(x0 / cell))
    const c1 = Math.min(gw - 1, Math.floor((x1 - 0.01) / cell))
    const r0 = Math.max(0, Math.floor(y0 / cell))
    const r1 = Math.min(gh - 1, Math.floor((y1 - 0.01) / cell))
    let n = 0
    let c = 0
    for (let j = r0; j <= r1; j++)
      for (let i = c0; i <= c1; i++) {
        n++
        if (F[j * gw + i] < CLEAR) c++
      }
    return n ? c / n : 0
  }

  /** the mean fog over a set of cells */
  meanF(cells: ArrayLike<number>) {
    let s = 0
    for (let i = 0; i < cells.length; i++) s += this.F[cells[i]]
    return cells.length ? s / cells.length : 1
  }
}

// ---------------------------------------------------------------- water

/** water a stroke gathers per px through fog it clears (the spec's 0.02 x the mean F removed, per px). Counted as the
 *  area of fog cleared over the brush's width, so it does not depend on how often the brush is stamped: 0.0025 makes a
 *  drip of about 425 px of stroke through thick fog. A long stroke ends in a drip, a dab does not. */
export const WATER = 0.0025
/** m gathered for `area` px² of fog cleared by a brush of radius r */
export const waterFor = (area: number, r: number) => (WATER * area) / (2 * r)
/** a bead with this much runs */
export const RUN = 1
/** below this a running bead stops */
export const STOP = 0.3
/** running: m lost per px, and gained per px of fog crossed (times F) */
export const LOSS = 0.002
export const GAIN = 0.0022
export const DRY_S = 20
/** a running bead's speed, px/s: SPEED0 + SPEED_M m */
export const SPEED0 = 30
export const SPEED_M = 50
export const MAX_RUNNING = 12
export const SILL_BEADS = 30

export interface Bead {
  x: number
  y: number
  m: number
  running: boolean
  /** seconds since it stopped (drying) */
  dry: number
  /** wander: the x it is heading to, and the y where it picks the next one */
  x0: number
  tx: number
  ty0: number
  ty: number
  /** px run, for the trail's little beads */
  ran: number
  /** a shake (tap): seconds left */
  shake: number
  id: number
}

export interface WaterEvents {
  /** a bead ran into the gasket */
  sill?(b: Bead): void
  /** a running bead crossed (x0,y0)-(x1,y1): the trail */
  trail?(b: Bead, x0: number, y0: number, x1: number, y1: number): void
  /** a bead started to run */
  run?(b: Bead): void
}

export class Water {
  beads: Bead[] = []
  /** beads along the bottom of the glass (x, size) */
  sill: { x: number; r: number }[] = []
  private nextId = 1
  readonly glass: Glass
  /** glass size, CSS px */
  readonly w: number
  readonly h: number
  readonly rand: () => number
  constructor(glass: Glass, w: number, h: number, rand: () => number) {
    this.glass = glass
    this.w = w
    this.h = h
    this.rand = rand
  }

  add(x: number, y: number, m: number): Bead {
    const b: Bead = { x, y, m, running: false, dry: 0, x0: x, tx: x, ty0: y, ty: y + 40, ran: 0, shake: 0, id: this.nextId++ }
    this.beads.push(b)
    if (m >= RUN) this.start(b)
    return b
  }

  running() {
    let n = 0
    for (const b of this.beads) if (b.running) n++
    return n
  }

  start(b: Bead, ev?: WaterEvents) {
    if (b.running || this.running() >= MAX_RUNNING) return false
    b.running = true
    b.dry = 0
    this.pickWander(b)
    ev?.run?.(b)
    return true
  }

  private pickWander(b: Bead) {
    b.x0 = b.x
    b.ty0 = b.y
    b.ty = b.y + 40
    // up to 6 px, mostly less (triangular), so the trail bends rather than zigzags
    b.tx = Math.min(this.w - 3, Math.max(3, b.x + (this.rand() + this.rand() - 1) * 6))
  }

  /** a knuckle on the glass at (x, y): beads near it shake, and the heavier ones let go */
  tap(x: number, y: number, ev?: WaterEvents) {
    for (const b of this.beads) {
      if (Math.hypot(b.x - x, b.y - y) > 60) continue
      b.shake = 0.35
      if (!b.running && b.m >= 0.6) {
        b.m = Math.max(b.m, RUN)
        this.start(b, ev)
      }
    }
  }

  step(dt: number, ev?: WaterEvents, reduced = false) {
    const g = this.glass
    const gone: Bead[] = []
    for (const b of this.beads) {
      if (b.shake > 0) b.shake = Math.max(0, b.shake - dt)
      if (!b.running) {
        if (b.m >= RUN) this.start(b, ev)
        else {
          b.dry += dt
          if (b.dry > DRY_S) gone.push(b)
          continue
        }
        if (!b.running) continue
      }
      // reduced motion: a bead appears at the bottom of its path without running
      // (spec 60 + 80 m; slower reads better as a drip on glass, and lets a still catch several on their way)
      let dist = reduced ? this.h : (SPEED0 + SPEED_M * Math.min(b.m, 2.5)) * dt
      while (dist > 0 && b.running) {
        const d = Math.min(dist, 2)
        dist -= d
        const ox = b.x
        const oy = b.y
        b.y += d
        const k = Math.min(1, (b.y - b.ty0) / (b.ty - b.ty0))
        // ease in and out between wander targets, so the trail bends rather than kinks
        b.x = b.x0 + (b.tx - b.x0) * (k * k * (3 - 2 * k))
        if (b.y >= b.ty) this.pickWander(b)
        b.ran += d
        const f = g.fogAt(b.x, b.y)
        b.m += -LOSS * d + GAIN * f * d
        g.trail(b.x, b.y)
        ev?.trail?.(b, ox, oy, b.x, b.y)
        // meets a bead: takes its water
        for (const o of this.beads) {
          if (o === b || gone.includes(o)) continue
          if (Math.abs(o.x - b.x) < 3 + 2 * o.m && o.y > b.y - 2 && o.y - b.y < 4) {
            b.m += o.m
            gone.push(o)
          }
        }
        if (b.y >= this.h - 3) {
          b.running = false
          gone.push(b)
          this.toSill(b.x, b.m)
          ev?.sill?.(b)
          break
        }
        if (b.m < STOP) {
          b.running = false
          b.dry = 0
          b.m = Math.max(b.m, 0.2)
        }
      }
    }
    if (gone.length) this.beads = this.beads.filter((b) => !gone.includes(b))
  }

  toSill(x: number, m: number) {
    const near = this.sill.find((s) => Math.abs(s.x - x) < 6)
    if (near) near.r = Math.min(4.5, near.r + 0.4 * m)
    else {
      this.sill.push({ x, r: Math.min(4, 1.6 + m) })
      if (this.sill.length > SILL_BEADS) this.sill.shift()
    }
  }
}

// ---------------------------------------------------------------- the bus

/** scene px between stops; five stops, then the strip repeats */
export const STOP_GAP = 480
export const STRIP = STOP_GAP * 5
export const SPEED = 36
const RAMP = 2
const STAND = 6
/** the fourth stop is passed without stopping */
export const SKIP_STOP = 4

export interface BusState {
  /** scene px scrolled (0 at stop 1) */
  x: number
  /** px/s */
  v: number
  /** standing at a stop with its doors open: 1..5, else 0 */
  halt: number
}

interface Phase {
  t0: number
  dur: number
  x0: number
  v0: number
  a: number
  halt: number
}

/** stand, pull away, cruise, slow; from stop 3 the bus runs on past stop 4 to stop 5 */
const PHASES: Phase[] = (() => {
  const out: Phase[] = []
  let t = 0
  let x = 0
  const add = (dur: number, v0: number, a: number, halt = 0) => {
    out.push({ t0: t, dur, x0: x, v0, a, halt })
    t += dur
    x += v0 * dur + (a * dur * dur) / 2
  }
  for (const [stop, gap] of [[1, 1], [2, 1], [3, 2], [5, 1]] as const) {
    add(STAND, 0, 0, stop)
    add(RAMP, 0, SPEED / RAMP)
    add((gap * STOP_GAP - SPEED * RAMP) / SPEED, SPEED, 0)
    add(RAMP, SPEED, -SPEED / RAMP)
  }
  return out
})()

/** seconds in one round of five stops (about 99) */
export const CYCLE = PHASES[PHASES.length - 1].t0 + PHASES[PHASES.length - 1].dur

/** where the bus is, t seconds after it stood at stop 1 with its doors just opened */
export function busAt(t: number): BusState {
  const u = ((t % CYCLE) + CYCLE) % CYCLE
  for (const p of PHASES) {
    if (u >= p.t0 + p.dur) continue
    const s = u - p.t0
    return { x: (p.x0 + p.v0 * s + (p.a * s * s) / 2) % STRIP, v: p.v0 + p.a * s, halt: p.halt }
  }
  return { x: 0, v: 0, halt: 1 }
}

/** the time in the cycle at which the bus has just stopped at a stop (1, 2, 3 or 5) */
export function haltTime(stop: number) {
  return PHASES.find((p) => p.halt === stop)?.t0 ?? 0
}
