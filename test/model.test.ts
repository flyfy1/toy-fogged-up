// node --test test/  (Node 23+ strips the types). Reproduces the regrowth table in the spec (section 3), first from
// the closed form, then by running the live grid forward in small steps with G held at 1; then the ghost's two
// stills (the heart over the message at 60 s and at 8 minutes), and the bus's round.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CYCLE, Glass, MESSAGE, STOP_GAP, busAt, ceilOf, haltTime, regrowTime, segAlpha } from '../src/model.ts'

// [F reached, seconds on never-touched glass (ceil 1.0), seconds over a finger mark (ceil 0.82) or null]
const TABLE: [number, number, number | null][] = [
  [0.3, 6.7, null],
  [0.6, 19.0, 27.6],
  [0.8, 34.3, 80.3],
  [0.9, 49.5, null],
]

test('the regrowth table, closed form', () => {
  for (const [f, t1, t2] of TABLE) {
    assert.equal(regrowTime(1, 0.05, f).toFixed(1), t1.toFixed(1), `ceil 1, F ${f}`)
    if (t2 !== null) assert.equal(regrowTime(0.82, 0.05, f).toFixed(1), t2.toFixed(1), `ceil 0.82, F ${f}`)
  }
  // over a finger mark it never reaches 0.9: it rests at 0.82
  assert.ok(!Number.isFinite(regrowTime(0.82, 0.05, 0.9)) || Number.isNaN(regrowTime(0.82, 0.05, 0.9)))
})

/** a 1 x 1 glass, fogged to 0.05, stepped forward at dt until F passes f; G held at `g` */
function run(g: number, f: number, dt = 0.01) {
  const gl = new Glass(1, 1, 4)
  gl.F[0] = 0.05
  let t = 0
  while (gl.F[0] < f && t < 400) {
    gl.G[0] = g
    gl.step(dt)
    t += dt
  }
  return t
}

test('the regrowth table, stepped on the grid', () => {
  for (const [f, t1, t2] of TABLE) {
    assert.equal(run(0, f).toFixed(1), t1.toFixed(1), `untouched, F ${f}`)
    if (t2 !== null) assert.equal(run(1, f).toFixed(1), t2.toFixed(1), `finger mark, F ${f}`)
  }
  // with G held at 1 it settles at 0.82 and never reaches 0.9
  const gl = new Glass(1, 1, 4)
  gl.F[0] = 0.05
  for (let i = 0; i < 4000; i++) {
    gl.G[0] = 1
    gl.step(0.1)
  }
  assert.ok(Math.abs(gl.F[0] - 0.82) < 1e-4)
})

test('1 s steps match 10 ms steps (the stills run the model forward in 1 s steps)', () => {
  const a = new Glass(1, 1, 4)
  const b = new Glass(1, 1, 4)
  a.F[0] = b.F[0] = 0.05
  a.G[0] = b.G[0] = 1
  for (let i = 0; i < 60; i++) a.step(1)
  for (let i = 0; i < 6000; i++) b.step(0.01)
  assert.ok(Math.abs(a.F[0] - b.F[0]) < 2e-3, `${a.F[0]} vs ${b.F[0]}`)
  assert.ok(Math.abs(a.G[0] - b.G[0]) < 1e-4)
})

test('the stroke layer fades by the same law as the fog', () => {
  for (const t of [6.7, 19, 34.3]) {
    const f = 1 - 0.95 * segAlpha(t)
    const g = new Glass(1, 1, 4)
    g.F[0] = 0.05
    g.step(t)
    assert.ok(Math.abs(f - g.F[0]) < 1e-6, `t ${t}`)
  }
})

test('ghost: the heart over the message, at 60 s and at 8 minutes', () => {
  // cell 0: the heart over plain glass; cell 1: the heart over the message; cell 2: the message alone
  const g = new Glass(3, 1, 4)
  g.setMessage([0, 1, 1])
  g.wipe(2, 2, 1)
  g.wipe(6, 2, 1)
  assert.equal(g.G[0], 1)
  assert.equal(g.G[1], 1)
  assert.equal(g.G[2], 0)
  // 60 s: the heart is a thinner band; inside it the message cannot be told from the heart (within 0.04)
  g.step(60)
  const c = (i: number) => ceilOf(g.G[i], g.M[i])
  assert.ok(g.F[0] < 0.88 && g.F[0] > 0.8, `heart at 60 s: ${g.F[0]}`)
  assert.ok(Math.abs(g.F[0] - g.F[1]) < 0.04)
  // 8 minutes: the heart has gone (its ceiling within 0.03 of untouched glass), the message is back at 1 - 0.18 x 0.58
  g.step(420)
  const rest = 1 - 0.18 * MESSAGE
  assert.ok(c(0) > 0.97, `heart ceiling at 8 min: ${c(0)}`)
  assert.ok(Math.abs(g.F[1] - rest) < 1e-3 && Math.abs(g.F[2] - rest) < 1e-3)
  assert.ok(g.F[0] - g.F[1] > 0.07)
})

test('the bus: five stops in about 100 s, stop 4 passed without stopping', () => {
  assert.ok(CYCLE > 95 && CYCLE < 102, `cycle ${CYCLE}`)
  for (const s of [1, 2, 3, 5]) {
    const b = busAt(haltTime(s) + 3)
    assert.equal(b.halt, s)
    assert.ok(Math.abs(b.x - STOP_GAP * (s - 1)) < 1e-6, `stop ${s} at ${b.x}`)
  }
  // nowhere in the round does the bus stand at stop 4, and it passes it at full speed
  for (let t = 0; t < CYCLE; t += 0.05) assert.notEqual(busAt(t).halt, 4)
  let passed = false
  for (let t = 0; t < CYCLE; t += 0.01) {
    const b = busAt(t)
    if (Math.abs(b.x - STOP_GAP * 3) < 0.5) {
      passed = true
      assert.equal(b.v, 36)
    }
  }
  assert.ok(passed)
  // the strip loops without a jump
  assert.ok(busAt(CYCLE - 0.001).x > 2399 || busAt(CYCLE - 0.001).x < 0.1)
})
