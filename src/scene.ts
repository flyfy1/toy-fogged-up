// Fogged Up: what is behind the glass, and the glass's frame (spec section 4). Everything here is baked once.
//
// The sharp strip: a winter street at rush hour seen sideways from a bus seat, 2,400 x 696 scene px, wrapping. Night
// sky, flat buildings with lit windows, shop fronts as blocks of colour, sodium lamps, bare trees with strings of small
// lights, the stop signs, and at the bottom the roofs and tail lights of the standing traffic. No people, no names.
// Each light is also listed, so the fogged strip can turn it into a soft disc.
// The fogged strip: the sharp one blurred by drawing it small and back up twice (no ctx.filter), a pale veil, and the
// lights as discs added on top (the fog scatters them into bokeh). Baked at scene resolution: it is blurred anyway.
// The glass layer (fixed to the glass, not the street): the fine speckle of droplets, and a little more fog low down.
import { STOP_GAP, STRIP, rng } from './model'

export const SCENE_H = 696

export interface Light {
  x: number
  y: number
  /** the disc's radius in the fog, scene px */
  r: number
  c: string
  /** 0..1 */
  a: number
}

/** where the five stop signs stand in the strip (scene px): the plate's left edge, top and size */
export const SIGN = { dx: 186, y: 250, w: 130, h: 80 }
export const signX = (stop: number) => STOP_GAP * (stop - 1) + SIGN.dx
/** the cat at stop 3, on the sill of a lit window (scene px; the window's box) */
export const CAT_WIN = { x: STOP_GAP * 2 + 84, y: 276, w: 46, h: 46 }

export interface SignText {
  /** five names in the reader's language, and the small second line on each plate */
  big: readonly string[]
  small: readonly string[]
  /** the strip under stop 4's plate (本站不停) */
  skip: string
}

const WARM = '#FFCF8A'
const COOL = '#BFE0FF'
const SODIUM = '#FFB45A'
const RED = '#FF3B30'
const AMBER = '#FFA21F'

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

/** draw at x and at its wrapped copies, so the strip has no seam */
function wrap(x: number, w: number, f: (x: number) => void) {
  f(x)
  if (x + w > STRIP) f(x - STRIP)
  if (x < 0) f(x + STRIP)
}

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, a: number) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r)
  gr.addColorStop(0, rgba(c, a))
  gr.addColorStop(0.35, rgba(c, a * 0.35))
  gr.addColorStop(1, rgba(c, 0))
  g.fillStyle = gr
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

export function bakeSharp(k: number, text: SignText): { c: HTMLCanvasElement; lights: Light[] } {
  const c = document.createElement('canvas')
  c.width = Math.round(STRIP * k)
  c.height = Math.round(SCENE_H * k)
  const g = c.getContext('2d')!
  g.scale(k, k)
  const R = rng(20261203)
  const r = (a: number, b: number) => a + R() * (b - a)
  const lights: Light[] = []
  const light = (x: number, y: number, rad: number, col: string, a: number) => wrap(x, 1, (xx) => lights.push({ x: xx, y, r: rad, c: col, a }))

  // ---- sky, with the city's glow low down
  const sky = g.createLinearGradient(0, 0, 0, 300)
  sky.addColorStop(0, '#101826')
  sky.addColorStop(0.75, '#1B2740')
  sky.addColorStop(1, '#2A2C3A')
  g.fillStyle = sky
  g.fillRect(0, 0, STRIP, 340)

  // ---- far buildings: a lower, paler row behind
  for (let x = -20; x < STRIP; ) {
    const w = r(50, 130)
    const top = r(40, 150)
    wrap(x, w, (xx) => {
      g.fillStyle = '#151D2C'
      g.fillRect(xx, top, w, 340 - top)
      for (let y = top + 8; y < 300; y += 14)
        for (let wx = xx + 6; wx < xx + w - 6; wx += 10)
          if (R() < 0.18) {
            g.fillStyle = rgba(R() < 0.7 ? WARM : COOL, r(0.25, 0.55))
            g.fillRect(wx, y, 4, 6)
          }
    })
    x += w + r(-10, 8)
  }

  // ---- the near buildings: facades from the first floor up, windows in floors
  const GROUND = 336
  const shops: { x: number; w: number }[] = []
  for (let x = 0; x < STRIP; ) {
    let w = Math.round(r(150, 250))
    if (x + w > STRIP - 60) w = STRIP - x
    const top = r(-60, 90)
    const tone = ['#0C121C', '#0E1521', '#0A1019', '#101722'][Math.floor(R() * 4)]
    const x0 = x
    shops.push({ x: x0, w })
    wrap(x0, w, (xx) => {
      g.fillStyle = tone
      g.fillRect(xx, top, w, GROUND - top + 2)
      // a parapet and the floor lines
      g.fillStyle = 'rgba(255,255,255,0.035)'
      g.fillRect(xx, top, w, 3)
      for (let y = top + 38; y < GROUND; y += 36) g.fillRect(xx, y, w, 1.5)
      // a drainpipe at one edge
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.fillRect(xx + w - 5, top, 2.5, GROUND - top)
      // the street lights and shop light warm the lower floors
      const warm = g.createLinearGradient(0, GROUND - 160, 0, GROUND)
      warm.addColorStop(0, 'rgba(255,170,90,0)')
      warm.addColorStop(1, 'rgba(255,170,90,0.1)')
      g.fillStyle = warm
      g.fillRect(xx, GROUND - 160, w, 160)
    })
    // windows: columns and floors, some lit warm or cool, some dark, some curtained halfway
    const cols = Math.max(2, Math.floor((w - 20) / 30))
    const gap = (w - cols * 16) / (cols + 1)
    const R2 = rng(Math.floor(x0 * 7 + 3))
    for (let fy = top + 12; fy < GROUND - 44; fy += 36) {
      const floorLit = R2() < 0.85
      for (let ci = 0; ci < cols; ci++) {
        const wx = x0 + gap + ci * (16 + gap)
        // the cat's window is drawn by itself
        if (wx + 16 > CAT_WIN.x - 8 && wx < CAT_WIN.x + CAT_WIN.w + 8 && fy + 22 > CAT_WIN.y - 6 && fy < CAT_WIN.y + CAT_WIN.h + 6) continue
        const lit = floorLit && R2() < 0.52
        const cool = R2() < 0.28
        const b = 0.45 + R2() * 0.55
        const half = R2() < 0.25
        const ac = R2() < 0.18
        wrap(wx, 16, (xx) => {
          g.fillStyle = '#060A10'
          g.fillRect(xx - 1, fy - 1, 18, 24)
          // a sill, and on some floors an air-conditioner box under the window
          g.fillStyle = 'rgba(255,255,255,0.05)'
          g.fillRect(xx - 2, fy + 23, 20, 1.5)
          if (ac) {
            g.fillStyle = '#1E2530'
            g.fillRect(xx + 1, fy + 25, 14, 7)
            g.fillStyle = 'rgba(0,0,0,0.35)'
            for (let k = 0; k < 3; k++) g.fillRect(xx + 3 + k * 4, fy + 26.5, 2, 4)
          }
          if (!lit) {
            g.fillStyle = 'rgba(120,150,190,0.08)'
            g.fillRect(xx, fy, 16, 22)
            return
          }
          const col = cool ? COOL : WARM
          const gr = g.createLinearGradient(0, fy, 0, fy + 22)
          gr.addColorStop(0, rgba(col, b * 0.75))
          gr.addColorStop(1, rgba(col, b))
          g.fillStyle = gr
          g.fillRect(xx, half ? fy + 9 : fy, 16, half ? 13 : 22)
          if (half) {
            g.fillStyle = rgba(col, b * 0.25)
            g.fillRect(xx, fy, 16, 9)
          }
          // the frame's cross bar
          g.fillStyle = 'rgba(6,10,16,0.85)'
          g.fillRect(xx + 7.5, fy, 1.2, 22)
          g.fillRect(xx, fy + 8, 16, 1)
        })
        if (lit) light(wx + 8, fy + 11, 9, cool ? COOL : WARM, b * 0.32)
      }
    }
    x += w + (R() < 0.3 ? Math.round(r(6, 24)) : 0)
  }

  // ---- the cat's window, stop 3: warm, a pot plant at one end, a cat on the sill, its tail hanging below
  {
    const { x, y, w, h } = CAT_WIN
    g.fillStyle = '#060A10'
    g.fillRect(x - 3, y - 3, w + 6, h + 6)
    const gr = g.createLinearGradient(0, y, 0, y + h)
    gr.addColorStop(0, rgba(WARM, 0.8))
    gr.addColorStop(1, rgba('#FFB070', 0.95))
    g.fillStyle = gr
    g.fillRect(x, y, w, h)
    // a lamp shade glowing inside, top right
    glow(g, x + w - 10, y + 10, 14, '#FFF0C8', 0.6)
    // curtain at the left
    g.fillStyle = 'rgba(150,70,40,0.55)'
    g.fillRect(x, y, 7, h)
    // the sill
    g.fillStyle = '#2A2F38'
    g.fillRect(x - 5, y + h, w + 10, 4)
    // the cat, sitting, seen from the side, facing right: body, head, two ears, a tail over the sill
    g.fillStyle = '#07090D'
    const cx = x + 22
    const sy = y + h
    g.beginPath()
    g.ellipse(cx, sy - 11, 9.5, 11.5, 0, 0, Math.PI * 2)
    g.fill()
    g.beginPath()
    g.ellipse(cx + 5, sy - 25, 6.8, 6, 0, 0, Math.PI * 2)
    g.fill()
    g.beginPath()
    g.moveTo(cx + 0.5, sy - 28)
    g.lineTo(cx + 1.5, sy - 36)
    g.lineTo(cx + 5, sy - 30)
    g.moveTo(cx + 6, sy - 30)
    g.lineTo(cx + 10, sy - 36.5)
    g.lineTo(cx + 11, sy - 27.5)
    g.fill()
    g.strokeStyle = '#07090D'
    g.lineWidth = 3.2
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(cx - 7, sy - 3)
    g.bezierCurveTo(cx - 12, sy + 2, cx - 13, sy + 10, cx - 9, sy + 17)
    g.stroke()
    // a pot plant at the right
    g.fillStyle = '#3A2418'
    g.fillRect(x + w - 13, y + h - 9, 9, 9)
    g.fillStyle = '#10231A'
    g.beginPath()
    g.ellipse(x + w - 8.5, y + h - 14, 7, 6, 0, 0, Math.PI * 2)
    g.fill()
    light(x + w / 2, y + h / 2, 22, WARM, 0.55)
  }

  // ---- ground floor: shop fronts as blocks of colour (lit glass, a band above, no names), or shutters
  const R3 = rng(77)
  for (const s of shops) {
    const n = s.w > 200 ? 2 : 1
    for (let i = 0; i < n; i++) {
      const sx = s.x + (s.w / n) * i + 6
      const sw = s.w / n - 12
      const kind = R3()
      const band = ['#B8322A', '#1F7A55', '#2456A8', '#C77A1E', '#7A2E8C', '#167A86'][Math.floor(R3() * 6)]
      const bandLit = R3() < 0.7
      wrap(sx, sw, (xx) => {
        // the band above the shop: a lit light box, plain
        g.fillStyle = bandLit ? band : '#1A1F28'
        g.fillRect(xx, GROUND + 4, sw, 20)
        if (bandLit) {
          g.fillStyle = 'rgba(255,255,255,0.16)'
          g.fillRect(xx + 4, GROUND + 8, sw - 8, 12)
          g.fillStyle = 'rgba(255,255,255,0.25)'
          g.fillRect(xx, GROUND + 4, sw, 1.5)
        }
        if (kind < 0.22) {
          // shutter, down
          g.fillStyle = '#1B2029'
          g.fillRect(xx, GROUND + 26, sw, 452 - GROUND - 26)
          g.fillStyle = 'rgba(0,0,0,0.4)'
          for (let y = GROUND + 30; y < 452; y += 5) g.fillRect(xx, y, sw, 1.2)
          return
        }
        const cool = kind > 0.72
        const top = GROUND + 26
        const gr = g.createLinearGradient(0, top, 0, 452)
        if (cool) {
          gr.addColorStop(0, '#E8F4FF')
          gr.addColorStop(1, '#9FC8E8')
        } else {
          gr.addColorStop(0, '#FFE2AE')
          gr.addColorStop(1, '#D8873C')
        }
        g.fillStyle = gr
        g.fillRect(xx, top, sw, 452 - top)
        // inside: shelves in the cool ones, hanging lamps and dark tables in the warm ones
        if (cool) {
          g.fillStyle = 'rgba(40,70,100,0.35)'
          for (let y = top + 16; y < 446; y += 16) g.fillRect(xx + 4, y, sw - 8, 3)
          g.fillStyle = 'rgba(200,60,50,0.35)'
          for (let y = top + 10; y < 446; y += 16) for (let bx = xx + 6; bx < xx + sw - 8; bx += 7) if ((bx * 13 + y) % 5 < 2) g.fillRect(bx, y, 4, 5)
        } else {
          for (let lx = xx + 18; lx < xx + sw - 10; lx += 34) {
            g.fillStyle = 'rgba(60,30,10,0.6)'
            g.fillRect(lx - 0.5, top, 1, 12)
            glow(g, lx, top + 15, 10, '#FFF4D8', 0.9)
            g.fillStyle = 'rgba(70,35,15,0.55)'
            g.fillRect(lx - 12, 432, 24, 4)
            g.fillRect(lx - 1.5, 436, 3, 16)
          }
        }
        // the mullions and the frame
        g.fillStyle = 'rgba(10,14,20,0.9)'
        g.fillRect(xx, top, sw, 2)
        for (let mx = xx; mx <= xx + sw; mx += sw / Math.max(2, Math.round(sw / 45))) g.fillRect(mx - 1, top, 2, 452 - top)
      })
      const top = GROUND + 26
      if (kind >= 0.22) {
        const col = kind > 0.72 ? '#DDEEFF' : '#FFD9A0'
        for (let lx = sx + 14; lx < sx + sw - 6; lx += 26) light(lx, top + 28 + R3() * 50, 16, col, 0.28)
      }
      if (bandLit) for (let lx = sx + 10; lx < sx + sw - 4; lx += 22) light(lx, GROUND + 14, 9, band, 0.5)
    }
  }

  // ---- the pavement and the kerb, wet: the shops' light lies on it
  g.fillStyle = '#161B24'
  g.fillRect(0, 452, STRIP, 26)
  g.fillStyle = 'rgba(255,210,150,0.06)'
  g.fillRect(0, 452, STRIP, 8)
  g.fillStyle = '#2A303A'
  g.fillRect(0, 476, STRIP, 3)

  // ---- the road, wet
  const road = g.createLinearGradient(0, 479, 0, SCENE_H)
  road.addColorStop(0, '#0D1118')
  road.addColorStop(1, '#07090D')
  g.fillStyle = road
  g.fillRect(0, 479, STRIP, SCENE_H - 479)

  // ---- bare trees on the pavement, with strings of small lights (behind the signs, never in front of one)
  const trees: number[] = []
  for (let x = 120; x < STRIP; x += r(280, 360)) {
    const near = [1, 2, 3, 4, 5].some((s) => Math.abs(x - (signX(s) + SIGN.w / 2)) < 120)
    if (!near && Math.abs(x - (CAT_WIN.x + CAT_WIN.w / 2)) > 80) trees.push(x)
  }
  for (const tx of trees) {
    const RT = rng(Math.floor(tx))
    const segs: [number, number, number, number, number][] = []
    const branch = (x: number, y: number, a: number, len: number, w: number, d: number) => {
      const x2 = x + Math.cos(a) * len
      const y2 = y + Math.sin(a) * len
      segs.push([x, y, x2, y2, w])
      if (d <= 0) return
      const n = d > 3 ? 2 : 2 + (RT() < 0.5 ? 1 : 0)
      for (let i = 0; i < n; i++) branch(x2, y2, a + (RT() - 0.5) * 1.1 + (i - (n - 1) / 2) * 0.45, len * (0.68 + RT() * 0.12), w * 0.68, d - 1)
    }
    branch(tx, 478, -Math.PI / 2 + (RT() - 0.5) * 0.08, 70, 7, 6)
    wrap(tx - 130, 260, (xx) => {
      const dx = xx - (tx - 130)
      g.strokeStyle = '#090C12'
      g.lineCap = 'round'
      for (const [x1, y1, x2, y2, w] of segs) {
        g.lineWidth = Math.max(0.7, w)
        g.beginPath()
        g.moveTo(x1 + dx, y1)
        g.lineTo(x2 + dx, y2)
        g.stroke()
      }
    })
    // the string lights: small warm-white dots along the upper branches
    for (const [x1, y1, x2, y2, w] of segs) {
      if (w > 3.5) continue
      const len = Math.hypot(x2 - x1, y2 - y1)
      for (let s = RT() * 6; s < len; s += 5 + RT() * 4) {
        const px = x1 + ((x2 - x1) * s) / len
        const py = y1 + ((y2 - y1) * s) / len
        wrap(px - 3, 6, (xx) => {
          const dx = xx - (px - 3)
          glow(g, px + dx, py, 3.2, '#FFE9B8', 0.5)
          g.fillStyle = '#FFF6DE'
          g.beginPath()
          g.arc(px + dx, py, 0.75, 0, Math.PI * 2)
          g.fill()
        })
        if (RT() < 0.45) light(px, py, 4.5, '#FFE9B8', 0.22)
      }
    }
  }

  // ---- sodium street lamps: a pole, a short arm toward the road, a lamp with a halo, a pool of light below
  for (let i = 0; i < 10; i++) {
    const lx = i * 240 + 70
    wrap(lx - 70, 140, (xx) => {
      const x = xx + 70
      g.fillStyle = '#0A0E15'
      g.fillRect(x - 2, 120, 4, 358)
      g.fillRect(x - 3.5, 470, 7, 8)
      g.strokeStyle = '#0A0E15'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(x, 124)
      g.quadraticCurveTo(x + 4, 110, x + 22, 112)
      g.stroke()
      g.fillStyle = '#1A1E26'
      g.beginPath()
      g.ellipse(x + 24, 114, 10, 4, 0, Math.PI, 0)
      g.fill()
      glow(g, x + 24, 117, 70, SODIUM, 0.33)
      glow(g, x + 24, 117, 16, '#FFE2B0', 0.95)
      g.fillStyle = '#FFF3DC'
      g.beginPath()
      g.ellipse(x + 24, 117, 6, 2.2, 0, 0, Math.PI * 2)
      g.fill()
      // the pool on the wet pavement and road
      const pool = g.createRadialGradient(x + 24, 478, 0, x + 24, 478, 90)
      pool.addColorStop(0, rgba(SODIUM, 0.22))
      pool.addColorStop(1, rgba(SODIUM, 0))
      g.fillStyle = pool
      g.fillRect(x - 70, 450, 190, 80)
    })
    light(lx + 24, 117, 30, SODIUM, 0.9)
    light(lx + 24, 117, 62, SODIUM, 0.22)
  }

  // ---- the stop signs: a plain blue plate on a pole, white letters; stop 4 has a red strip, it is not served
  for (let s = 1; s <= 5; s++) {
    const x = signX(s)
    const { y, w, h } = SIGN
    wrap(x - 10, w + 20, (xx0) => {
      const xx = xx0 + 10
      g.fillStyle = '#3A414C'
      g.fillRect(xx + w / 2 - 3, y + h, 6, 478 - y - h)
      g.fillStyle = 'rgba(0,0,0,0.4)'
      g.fillRect(xx + 3, y + 3, w, h)
      g.fillStyle = '#1F5FA8'
      g.beginPath()
      g.roundRect(xx, y, w, h, 5)
      g.fill()
      g.strokeStyle = 'rgba(255,255,255,0.85)'
      g.lineWidth = 1.6
      g.beginPath()
      g.roundRect(xx + 4, y + 4, w - 8, h - 8, 3)
      g.stroke()
      // a faint sheen down the plate from the street light
      const sh = g.createLinearGradient(xx, y, xx + w, y + h)
      sh.addColorStop(0, 'rgba(255,255,255,0.10)')
      sh.addColorStop(0.5, 'rgba(255,255,255,0)')
      g.fillStyle = sh
      g.fillRect(xx, y, w, h)
      g.fillStyle = '#FFFFFF'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const big = text.big[s - 1]
      const small = text.small[s - 1]
      let fs = 30
      g.font = `700 ${fs}px ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans SC", "Hiragino Sans", sans-serif`
      while (g.measureText(big).width > w - 18 && fs > 12) {
        fs -= 1
        g.font = `700 ${fs}px ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans SC", "Hiragino Sans", sans-serif`
      }
      g.fillText(big, xx + w / 2, y + 32)
      let ss = 12
      g.font = `600 ${ss}px ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans SC", sans-serif`
      while (g.measureText(small).width > w - 16 && ss > 8) {
        ss -= 0.5
        g.font = `600 ${ss}px ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans SC", sans-serif`
      }
      g.fillStyle = 'rgba(255,255,255,0.85)'
      g.fillText(small, xx + w / 2, y + 58)
      if (s === 4) {
        g.fillStyle = '#C8452E'
        g.beginPath()
        g.roundRect(xx + 8, y + h + 4, w - 16, 18, 3)
        g.fill()
        g.fillStyle = '#FFFFFF'
        g.font = `700 11px ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans SC", sans-serif`
        g.fillText(text.skip, xx + w / 2, y + h + 13.5)
      }
    })
    light(x + 30, y + 40, 14, '#5C8FD8', 0.22)
    light(x + 100, y + 40, 14, '#5C8FD8', 0.22)
  }

  // ---- the traffic, standing: a far lane of small cars by the kerb, then the roofs of the near lane at the bottom.
  // Seen from the side and a little above; the traffic faces right, so the tail lights are at the left ends.
  const car = (x: number, base: number, len: number, hgt: number, body: string, near: boolean, Rc: () => number) => {
    const cabTop = base - hgt
    wrap(x - 30, len + 60, (xx0) => {
      const xx = xx0 + 30
      // the wet road under it: the lights' reflections, long and vertical
      const refl = (lx: number, col: string, a: number, wdt: number) => {
        const gr = g.createLinearGradient(0, base, 0, base + 34)
        gr.addColorStop(0, rgba(col, a))
        gr.addColorStop(1, rgba(col, 0))
        g.fillStyle = gr
        g.fillRect(lx - wdt / 2, base, wdt, 34)
      }
      if (!near) {
        refl(xx + 4, RED, 0.14, 7)
        refl(xx + len - 4, '#FFF1D0', 0.08, 9)
      }
      // body
      g.fillStyle = body
      g.beginPath()
      g.roundRect(xx, base - hgt * 0.5, len, hgt * 0.5, [6, 10, 3, 3])
      g.fill()
      // cabin
      g.beginPath()
      g.moveTo(xx + len * 0.16, base - hgt * 0.5)
      g.lineTo(xx + len * 0.27, cabTop + 2)
      g.quadraticCurveTo(xx + len * 0.3, cabTop, xx + len * 0.36, cabTop)
      g.lineTo(xx + len * 0.62, cabTop)
      g.quadraticCurveTo(xx + len * 0.68, cabTop, xx + len * 0.72, cabTop + 3)
      g.lineTo(xx + len * 0.84, base - hgt * 0.5)
      g.closePath()
      g.fill()
      // side windows: dark glass with a little of the street in them
      g.fillStyle = 'rgba(30,40,58,0.95)'
      g.beginPath()
      g.moveTo(xx + len * 0.21, base - hgt * 0.52)
      g.lineTo(xx + len * 0.29, cabTop + 4)
      g.lineTo(xx + len * 0.61, cabTop + 4)
      g.lineTo(xx + len * 0.78, base - hgt * 0.52)
      g.closePath()
      g.fill()
      g.fillStyle = 'rgba(255,190,110,0.12)'
      g.fillRect(xx + len * 0.35, cabTop + 5, len * 0.08, hgt * 0.3)
      g.fillStyle = body
      g.fillRect(xx + len * 0.47, cabTop + 3, 3, hgt * 0.5)
      // the roof catching the lamps
      g.fillStyle = 'rgba(255,190,120,0.22)'
      g.fillRect(xx + len * 0.34, cabTop, len * 0.27, 1.4)
      g.fillStyle = 'rgba(255,255,255,0.07)'
      g.fillRect(xx + 4, base - hgt * 0.5, len - 8, 1.4)
      // wheels (the far lane only; the near lane's are below the window)
      if (!near) {
        g.fillStyle = '#05070A'
        for (const wx of [0.2, 0.8]) {
          g.beginPath()
          g.arc(xx + len * wx, base, hgt * 0.17, Math.PI, 0)
          g.fill()
        }
      }
      // tail lights: a bar at the rear corner and the far one, a step inward; brake lights on
      const ty = base - hgt * 0.36
      const tw = near ? 6 : 4
      g.fillStyle = RED
      g.fillRect(xx - 0.5, ty - tw * 0.6, tw * 0.9, tw * 1.2)
      g.fillStyle = 'rgba(255,59,48,0.75)'
      g.fillRect(xx + tw * 1.4, ty - tw * 0.45, tw * 0.7, tw * 0.9)
      glow(g, xx + 2, ty, near ? 30 : 18, RED, 0.5)
      glow(g, xx + tw * 1.7, ty, near ? 16 : 10, RED, 0.35)
      // headlight glare ahead
      glow(g, xx + len + 2, ty + 1, near ? 34 : 22, '#FFF1D0', 0.35)
      g.fillStyle = '#FFF6E2'
      g.fillRect(xx + len - 3, ty - 2, 4, 3.5)
    })
    const ty = base - hgt * 0.36
    light(x + 2, ty, near ? 15 : 10, RED, 0.85)
    light(x + (near ? 6 : 4) * 1.7, ty, near ? 10 : 7, RED, 0.6)
    light(x + len + 2, ty + 1, near ? 14 : 10, '#FFF1D0', 0.55)
    // an indicator, on some, amber
    if (Rc() < 0.3) {
      wrap(x - 10, 20, (xx) => {
        g.fillStyle = AMBER
        g.fillRect(xx + 10 + 1, ty + 5, 3, 3)
        glow(g, xx + 10 + 2, ty + 6, 10, AMBER, 0.6)
      })
      light(x + 2, ty + 6, 8, AMBER, 0.6)
    }
  }
  const RC = rng(4242)
  const bodies = ['#141920', '#1C2028', '#2A1416', '#161E2C', '#3A3E46', '#202A22', '#5A5E66']
  // (each lane stops short of the wrap, so its last car does not land on its first)
  for (let x = 10; x < STRIP - 134 - 34; ) {
    const len = 104 + RC() * 30
    car(x, 552, len, 40, bodies[Math.floor(RC() * bodies.length)], false, RC)
    x += len + 24 + RC() * 40
  }
  for (let x = 40; x < STRIP - 260 - 80; ) {
    const len = 210 + RC() * 50
    car(x, 728, len, 112, bodies[Math.floor(RC() * bodies.length)], true, RC)
    x += len + 40 + RC() * 60
  }

  return { c, lights }
}

/** the fogged strip: the sharp strip blurred (small and back up, twice), the veil, and the lights as discs */
export function bakeFogged(sharp: HTMLCanvasElement, lights: Light[], k: number, veil = 0.47): HTMLCanvasElement {
  const W = Math.round(STRIP * k)
  const H = Math.round(SCENE_H * k)
  const mk = (w: number, h: number) => {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(w))
    c.height = Math.max(1, Math.round(h))
    return c
  }
  // halve in steps (a single big step skips pixels and the lights flicker in and out), with a wrapped margin
  const PAD = 64
  const sx = sharp.width / STRIP
  const halve = (c: HTMLCanvasElement, cw: number, ch: number, first: boolean) => {
    const pad = first ? PAD * sx : 0
    const o = mk((cw + 2 * pad) / 2, ch / 2)
    const g = o.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    if (first) {
      // the first step also adds a wrapped margin on both sides
      g.scale(0.5, 0.5)
      g.drawImage(c, pad, 0)
      g.drawImage(c, pad - cw, 0)
      g.drawImage(c, pad + cw, 0)
    } else g.drawImage(c, 0, 0, o.width, o.height)
    return o
  }
  let cur = halve(sharp, sharp.width, sharp.height, true)
  // keep halving until one eighth of scene px
  const target = ((STRIP + 2 * PAD) / 8) | 0
  while (cur.width / 2 >= target) cur = halve(cur, cur.width, cur.height, false)
  const up = (c: HTMLCanvasElement) => {
    const o = mk((STRIP + 2 * PAD) * k, H)
    const g = o.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(c, 0, 0, o.width, o.height)
    return o
  }
  let big = up(cur)
  // the second pass: down to a sixteenth and back up (shapes melt; what is left is light and colour)
  cur = big
  while (cur.width / 2 >= target / 2) cur = halve(cur, cur.width, cur.height, false)
  big = up(cur)
  // and smaller still, for the wide glow the fog throws round every light
  let wide = cur
  while (wide.width / 2 >= target / 4) wide = halve(wide, wide.width, wide.height, false)

  const out = mk(W, H)
  const g = out.getContext('2d')!
  g.drawImage(big, -PAD * k, 0)
  // the veil: condensation is pale; the scene goes grey-blue behind it
  g.fillStyle = `rgba(214,224,232,${veil})`
  g.fillRect(0, 0, W, H)
  // the light scattered in the fog: the scene's own glow, very wide, added
  g.globalCompositeOperation = 'lighter'
  g.globalAlpha = 0.42
  g.drawImage(wide, -PAD * k, 0, (STRIP + 2 * PAD) * k, H)
  g.globalAlpha = 1
  // the lights, scattered by the fog into soft discs, added on top
  g.scale(k, k)
  for (const L of lights) {
    const r = L.r * 1.3
    for (const dx of [0, -STRIP, STRIP]) {
      const x = L.x + dx
      if (x < -r || x > STRIP + r) continue
      // a disc with a soft edge and a faint brighter rim, as an out-of-focus light has
      const gr = g.createRadialGradient(x, L.y, 0, x, L.y, r)
      gr.addColorStop(0, rgba(L.c, L.a * 0.3))
      gr.addColorStop(0.6, rgba(L.c, L.a * 0.3))
      gr.addColorStop(0.78, rgba(L.c, L.a * 0.34))
      gr.addColorStop(0.9, rgba(L.c, L.a * 0.12))
      gr.addColorStop(1, rgba(L.c, 0))
      g.fillStyle = gr
      g.fillRect(x - r, L.y - r, r * 2, r * 2)
    }
  }
  g.globalCompositeOperation = 'source-over'
  return out
}

/** the layer fixed to the glass: a little more fog toward the bottom and the edges, and the fine speckle of droplets
 *  (about 900 to a 256 px square: a light dot with a darker dot under it), plus a sprinkle of larger ones */
export function bakeGlass(w: number, h: number, dpr: number, seed = 5): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.round(w * dpr)
  c.height = Math.round(h * dpr)
  const g = c.getContext('2d')!
  g.scale(dpr, dpr)
  const low = g.createLinearGradient(0, h * 0.55, 0, h)
  low.addColorStop(0, 'rgba(214,224,232,0)')
  low.addColorStop(1, 'rgba(214,224,232,0.12)')
  g.fillStyle = low
  g.fillRect(0, 0, w, h)
  for (const [x0, x1] of [
    [0, 26],
    [w, w - 26],
  ]) {
    const side = g.createLinearGradient(x0, 0, x1, 0)
    side.addColorStop(0, 'rgba(214,224,232,0.08)')
    side.addColorStop(1, 'rgba(214,224,232,0)')
    g.fillStyle = side
    g.fillRect(Math.min(x0, x1), 0, 26, h)
  }
  const R = rng(seed)
  const n = Math.round((w * h * 900) / (256 * 256))
  const px = 1 / dpr
  for (let i = 0; i < n; i++) {
    const x = Math.round(R() * w * dpr) / dpr
    const y = Math.round(R() * h * dpr) / dpr
    const s = R() < 0.8 ? px : px * 2
    g.fillStyle = `rgba(255,255,255,${0.22 + R() * 0.3})`
    g.fillRect(x, y, s, s)
    g.fillStyle = `rgba(30,40,55,${0.12 + R() * 0.2})`
    g.fillRect(x, y + s, s, s)
  }
  // larger droplets, 1.5 to 3 px: a light dot at the top, a darker crescent below
  const m = Math.round(n / 18)
  for (let i = 0; i < m; i++) {
    const x = R() * w
    const y = R() * h
    const r = 0.7 + R() * 0.8
    g.fillStyle = 'rgba(40,52,68,0.22)'
    g.beginPath()
    g.arc(x, y + r * 0.25, r, 0, Math.PI)
    g.fill()
    g.fillStyle = 'rgba(235,242,248,0.18)'
    g.beginPath()
    g.arc(x, y, r * 0.95, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,0.55)'
    g.fillRect(x - r * 0.45, y - r * 0.5, px * 1.5, px * 1.5)
  }
  return c
}

export interface Frame {
  /** the glass, CSS px */
  gx: number
  gy: number
  gw: number
  gh: number
  W: number
  H: number
}

/** the frame around the glass: black rubber gasket, the moulded bus wall with a seam, two screws and a notice; and the
 *  one faint band of a strip light reflected on the left third. Transparent over the glass. */
export function bakeFrame(f: Frame, dpr: number, notice: [string, string]): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.round(f.W * dpr)
  c.height = Math.round(f.H * dpr)
  const g = c.getContext('2d')!
  g.scale(dpr, dpr)
  const { gx, gy, gw, gh, W, H } = f
  const GK = 14
  const wallTop = gy + gh + GK
  // the wall
  const wall = g.createLinearGradient(0, wallTop, 0, H)
  wall.addColorStop(0, '#323840')
  wall.addColorStop(0.08, '#2C3138')
  wall.addColorStop(1, '#262A30')
  g.fillStyle = wall
  g.fillRect(0, wallTop - 2, W, H - wallTop + 2)
  // the sides beside the gasket (desktop: more wall at the sides)
  g.fillStyle = '#2C3138'
  g.fillRect(0, 0, gx - GK, wallTop)
  g.fillRect(gx + gw + GK, 0, W - gx - gw - GK, wallTop)
  // moulding: a lip under the gasket, a seam lower down
  g.fillStyle = 'rgba(255,255,255,0.06)'
  g.fillRect(0, wallTop + 3, W, 1)
  g.fillStyle = 'rgba(0,0,0,0.35)'
  g.fillRect(0, wallTop + 10, W, 2)
  const seam = wallTop + Math.min(70, (H - wallTop) * 0.52)
  g.fillStyle = 'rgba(0,0,0,0.42)'
  g.fillRect(0, seam, W, 1.5)
  g.fillStyle = 'rgba(255,255,255,0.05)'
  g.fillRect(0, seam + 1.5, W, 1)
  // a faint mottle, matt plastic
  const R = rng(91)
  for (let i = 0; i < (W * (H - wallTop)) / 60; i++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.03)'
    g.fillRect(R() * W, wallTop + R() * (H - wallTop), 1.5, 1.5)
  }
  // two screw heads
  for (const sx of [GK + 10, W - GK - 10]) {
    const sy = seam + 18
    g.fillStyle = '#1E2227'
    g.beginPath()
    g.arc(sx, sy, 5, 0, Math.PI * 2)
    g.fill()
    const sg = g.createRadialGradient(sx - 1.5, sy - 1.5, 0, sx, sy, 4.2)
    sg.addColorStop(0, '#5A6068')
    sg.addColorStop(1, '#30353C')
    g.fillStyle = sg
    g.beginPath()
    g.arc(sx, sy, 4.2, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = 'rgba(0,0,0,0.6)'
    g.lineWidth = 1.2
    g.beginPath()
    g.moveTo(sx - 3, sy - 1)
    g.lineTo(sx + 3, sy + 1)
    g.stroke()
  }
  // the notice: cream on dark red, two lines
  {
    const nw = 168
    const nh = 34
    const nx = gx + 12
    const ny = wallTop + 22
    g.fillStyle = 'rgba(0,0,0,0.35)'
    g.beginPath()
    g.roundRect(nx + 1, ny + 1.5, nw, nh, 3)
    g.fill()
    g.fillStyle = '#7E1E1A'
    g.beginPath()
    g.roundRect(nx, ny, nw, nh, 3)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,0.08)'
    g.fillRect(nx + 2, ny + 1, nw - 4, 1)
    g.fillStyle = '#F2E6CC'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `600 12px ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans SC", sans-serif`
    g.fillText(notice[0], nx + nw / 2, ny + 11.5)
    g.font = `500 9.5px ui-sans-serif, system-ui, -apple-system, sans-serif`
    g.fillStyle = 'rgba(242,230,204,0.85)'
    g.fillText(notice[1], nx + nw / 2, ny + 25)
  }
  // the gasket: black rubber, a 1 px lighter inner edge, rounded inside corners, dust in the bottom corners
  g.fillStyle = '#15171A'
  g.beginPath()
  g.rect(gx - GK, gy - 40, gw + 2 * GK, gh + GK + 40)
  g.roundRect(gx, gy - 40, gw, gh + 40, [0, 0, 10, 10])
  g.fill('evenodd')
  g.strokeStyle = '#2A2D31'
  g.lineWidth = 1
  g.beginPath()
  g.roundRect(gx - 0.5, gy - 40, gw + 1, gh + 40.5, [0, 0, 10.5, 10.5])
  g.stroke()
  g.strokeStyle = 'rgba(255,255,255,0.05)'
  g.beginPath()
  g.roundRect(gx - GK + 0.5, gy - 40, gw + 2 * GK - 1, gh + GK + 40 - 0.5, [0, 0, 4, 4])
  g.stroke()
  const RD = rng(17)
  for (const cx of [gx + 4, gx + gw - 4])
    for (let i = 0; i < 40; i++) {
      const a = RD() * Math.PI * 2
      const d = Math.abs(RD() * RD()) * 14
      g.fillStyle = `rgba(170,165,150,${0.08 + RD() * 0.18})`
      g.fillRect(cx + Math.cos(a) * d * (cx < gx + 10 ? -1 : 1) * 0.3 - (cx < gx + 10 ? 2 : -2), gy + gh + 3 + Math.sin(a) * 2.5, 1 + RD(), 1)
    }
  // the strip light's reflection: one faint vertical band on the left third, 4% white
  const bx = gx + gw * 0.2
  const band = g.createLinearGradient(bx - 22, 0, bx + 22, 0)
  band.addColorStop(0, 'rgba(255,255,255,0)')
  band.addColorStop(0.5, 'rgba(255,255,255,0.04)')
  band.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = band
  g.fillRect(bx - 22, gy, 44, gh)
  return c
}
