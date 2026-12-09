// Fogged Up / 起雾了 (fog.integ.life): a fogged bus window on a winter evening at rush hour. Wipe it and draw; the water
// you push aside runs down through your drawing; the fog grows back, thinner where fingers have been, and that is how
// the last passenger's 「不想上班」 shows. Words typed in the box go to the next passenger (?w=), as their ghost.
import { useEffect, useRef, useState } from 'react'
import { Hint } from './components/Hint'
import { MoreMenu } from './components/MoreMenu'
import { applyMeta, locale, t, tx, type Key } from './i18n'
import { landing, live, offer, parseWords, peakEvery, sharePeak, stats, syncWordsToUrl, trackLanding, wordsFromUrl } from './share'
import { act, startAnalytics, track } from './analytics'
import { Tag } from './components/Tag'
import { type GameApi, startGame } from './game'
import { sound } from './sound'

const Q = new URLSearchParams(location.search)
const SHOT = Q.get('shot')
const OG = SHOT === 'og'
const CJK = locale === 'zh-CN' || locale === 'ja'
/** the box takes up to 8 CJK or 16 Latin characters a line, two lines */
const MAX = 16
/** ?date= overrides the device's date */
const TODAY = (() => {
  const q = Q.get('date')
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return new Date(q + 'T12:00:00')
  return new Date()
})()
const MONDAY = TODAY.getDay() === 1

const fit = (w: string) => {
  const cjk = /[　-鿿＀-￯]/.test(w)
  return [...w].slice(0, cjk ? 8 : 16).join('')
}

/** the sender's words become the last passenger's message; otherwise the default, which goes by language */
function messageOf(words: string[]) {
  if (words.length) return words.slice(0, 2).map(fit).join('\n')
  return t('fog_ghost')
}

const num = (k: string) => {
  try {
    return Number(localStorage.getItem(k)) || 0
  } catch {
    return 0
  }
}
const save = (k: string, v: string | number) => {
  if (SHOT) return
  try {
    localStorage.setItem(k, String(v))
  } catch {
    /* private mode */
  }
}
const signsKept = (): Set<number> => {
  try {
    return new Set((localStorage.getItem('fog.signs') || '').split(',').map(Number).filter((n) => n >= 1 && n <= 5))
  } catch {
    return new Set()
  }
}

type Line = { text: string; id: number; ms: number }
let booted = false

/** CSS px from the bottom for the hint's lower edge. On a phone its default place (80 px from the bottom) is on top
 *  of the red "keep head and hands inside" plate; it sits just above the plate (a second line grows upward, away from
 *  it). A wide screen keeps the default (the plate is far to the left there). */
const hintTopFor = (): number | undefined => (window.innerWidth < 600 ? Math.round(window.innerHeight * 0.162 - 21) : undefined)

export default function App() {
  const host = useRef<HTMLDivElement>(null)
  const game = useRef<GameApi | null>(null)
  const [initial] = useState(() => wordsFromUrl(MAX).slice(0, 2))
  const [text, setText] = useState(() => initial.join(' '))
  const [touched, setTouched] = useState(false)
  const [hintTop, setHintTop] = useState(hintTopFor)
  useEffect(() => {
    const on = () => setHintTop(hintTopFor())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const [line, setLine] = useState<Line | null>(null)
  const [driver, setDriver] = useState<Line | null>(null)
  const [rival, setRival] = useState(false)
  const [card, setCard] = useState('')
  const urlTimer = useRef<number | undefined>(undefined)
  const wordsTimer = useRef<number | undefined>(undefined)
  const showRef = useRef<(key: Key) => void>(() => {})

  useEffect(() => {
    applyMeta('fog')
    stats.words = initial
    const queue: Line[] = []
    let busyUntil = 0
    let timer = 0
    const show = (text: string, ms = 3400) => {
      if (SHOT) return setLine({ text, id: performance.now() + Math.random(), ms: 60000 })
      queue.push({ text, id: performance.now() + Math.random(), ms })
      pump()
    }
    const pump = () => {
      const now = performance.now()
      if (now < busyUntil || !queue.length) return
      const l = queue.shift()!
      busyUntil = now + l.ms
      setLine(l)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        setLine(null)
        busyUntil = 0
        pump()
      }, l.ms)
    }
    const once = new Set<string>()
    const oneLine = (key: Key) => {
      if (once.has(key)) return
      once.add(key)
      show(t(key))
    }
    showRef.current = oneLine

    // counts: this visit, and kept on the device
    const kept = { s: SHOT ? 0 : num('fog.strokes'), d: SHOT ? 0 : num('fog.drips') }
    const signs = SHOT ? new Set<number>() : signsKept()
    let strokes = 0
    let drips = 0
    let sinceePeak = 0
    let taps: number[] = []
    let tapsAll = 0
    let peakTimer = 0
    let dTimer = 0
    const data = () => ({ s: kept.s + strokes, h: signs.size, d: kept.d + drips })
    const peak = (every = 0) => {
      if (SHOT || !game.current) return
      const p = { snap: game.current.snapshot(), data: data() }
      if (every) peakEvery('fog', every, p)
      else sharePeak('fog', p)
    }

    if (!SHOT && !booted) {
      booted = true
      startAnalytics('fog')
      trackLanding({ words: initial.length })
    }

    const plates = {
      big: tx('fog_stops').split('|'),
      small: tx('fog_stops2').split('|'),
      skip: t('fog_skip'),
    }
    const g = startGame(
      host.current!,
      {
        onReady() {
          if (SHOT === 'card') {
            void import('./card').then(async (m) => {
              const cd = await m.makeCard('fog', { snap: g.snapshot(), data: { s: 6, h: 2, d: 3 } })
              setCard(cd.url)
              document.body.dataset.ready = '1'
            })
            return
          }
          document.body.dataset.ready = '1'
        },
        onFirst() {
          setTouched(true)
        },
        onWipe() {
          if (SHOT !== 'sign' && SHOT !== 'cat') oneLine('fog_g1')
        },
        onStroke(len) {
          if (len < 40) return
          strokes++
          sinceePeak++
          save('fog.strokes', kept.s + strokes)
          if (SHOT) return
          act('wipe')
          if (strokes % 5 === 1) track('wipe', { len: len < 120 ? 0 : len < 400 ? 1 : 2 })
          // a drawing, not a cleaned window: 1.5 s after a stroke, three strokes since the last peak, 8% to 60% clear
          window.clearTimeout(peakTimer)
          peakTimer = window.setTimeout(() => {
            const c = g.clearShare()
            if (sinceePeak >= 3 && c >= 0.08 && c <= 0.6) {
              sinceePeak = 0
              peak()
            } else peak(strokes)
          }, 1500)
        },
        onTap() {
          tapsAll++
          const now = performance.now()
          taps = taps.filter((x) => now - x < 10000)
          taps.push(now)
          if (SHOT) return
          track('glass_tap', { n: tapsAll })
          // the third knock within 10 s: the driver (a tag); the link to smash 2 s after it
          if (taps.length >= 3 && !once.has('fog_g7')) {
            once.add('fog_g7')
            setDriver({ text: t('fog_g7'), id: now, ms: 4200 })
            window.clearTimeout(dTimer)
            dTimer = window.setTimeout(() => setDriver(null), 4200)
            offer('fog', 'tap', () => g.middle(), 2000)
          }
        },
        onSill(n) {
          drips++
          save('fog.drips', kept.d + drips)
          oneLine('fog_g3')
          if (SHOT) return
          act('drip')
          track('drip_sill', { n })
        },
        onSign(stop) {
          oneLine(`fog_s${stop}` as Key)
          if (signs.has(stop) && SHOT) return
          signs.add(stop)
          save('fog.signs', [...signs].join(','))
          if (SHOT) return
          track('sign_read', { halt: stop })
          peak()
        },
        onCat() {
          oneLine('fog_g6')
          if (!SHOT) track('cat_seen')
        },
        onCatTap() {
          if (!SHOT) offer('fog', 'cat', () => g.catAt(), 400)
        },
        onAllClear() {
          oneLine('fog_g5')
          if (!SHOT) track('all_clear')
        },
        onFogBack() {
          oneLine('fog_g4')
        },
        onGhost() {
          oneLine('fog_g2')
          if (SHOT) return
          act('ghost')
          track('ghost_seen')
        },
        onDripThrough() {
          oneLine('fog_g8')
        },
      },
      { message: messageOf(initial), cjk: CJK || /[　-鿿]/.test(initial.join('')), signs: plates, notice: ['请勿将头手伸出窗外', 'Keep head and hands inside'] },
    )
    game.current = g
    if (!SHOT) {
      live.data = data
      live.snap = () => game.current?.snapshot() ?? null
    }
    if (landing.recipient && initial.length && !SHOT) setRival(true)
    if (MONDAY && !SHOT && !(landing.recipient && initial.length)) window.setTimeout(() => oneLine('fog_g10'), 900)
    // the audio context costs ~100 ms to create: do it while idle, not on the first touch
    if (!SHOT) {
      const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: object) => number }).requestIdleCallback
      if (ric) ric(() => sound.prewarm(), { timeout: 1500 })
      else window.setTimeout(() => sound.prewarm(), 600)
    }
    // the session, on leaving: once per new count
    let sent = ''
    const onVis = () => {
      if (SHOT || document.visibilityState !== 'hidden') return
      const d = data()
      const key = `${strokes}|${signs.size}|${drips}`
      if (key === sent || !strokes) return
      sent = key
      track('session_fog', { strokes, signs: d.h, drips })
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(peakTimer)
      window.clearTimeout(dTimer)
      document.removeEventListener('visibilitychange', onVis)
      g.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onText = (value: string) => {
    setText(value)
    const words = parseWords(value.replace(/\s{2,}/g, ','), MAX).slice(0, 2).map(fit)
    stats.words = words
    window.clearTimeout(urlTimer.current)
    urlTimer.current = window.setTimeout(() => syncWordsToUrl(words), 300)
    window.clearTimeout(wordsTimer.current)
    if (words.length)
      wordsTimer.current = window.setTimeout(() => {
        showRef.current('fog_g9')
        track('words_set', { len: [...words.join('')].length })
      }, 1500)
  }

  const ui = !OG && SHOT !== 'card' && !Q.has('bare')

  return (
    <>
      <div ref={host} />
      {card && <img src={card} alt="" className="fixed inset-0 z-30 m-auto max-h-full max-w-full bg-[#0E1420] object-contain" />}
      {ui && (
        <input
          value={text}
          maxLength={40}
          placeholder={t('fog_words_ph')}
          enterKeyHint="done"
          aria-label={t('fog_words_ph')}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="fixed left-1/2 top-3 z-20 w-80 max-w-[86vw] -translate-x-1/2 rounded-full border border-white/15 bg-[#0E1420]/55 px-4 py-1.5 text-center text-base text-white placeholder-white/55 placeholder:text-sm outline-none backdrop-blur-md focus:border-white/35 focus:bg-[#0E1420]/75"
        />
      )}
      {line && ui && (
        <div key={line.id} style={SHOT ? { animation: 'none' } : { animationDuration: `${line.ms}ms` }} className="fog-line pointer-events-none fixed inset-x-0 top-[60px] z-10 flex justify-center px-6 select-none">
          <span className="max-w-[330px] text-balance rounded-2xl bg-[#141A24]/82 px-3.5 py-1.5 text-center text-[15px] font-medium leading-snug tracking-wide text-[#F4EBDD] shadow-[0_4px_14px_rgba(0,0,0,.3)] backdrop-blur-sm">
            {line.text}
          </span>
        </div>
      )}
      {driver && ui && (
        <div key={driver.id} className="fog-driver pointer-events-none fixed inset-x-0 top-[108px] z-10 flex justify-center px-6 select-none">
          <span className="-rotate-2 rounded-md bg-[#E9EEF2] px-3.5 py-1.5 text-[15px] font-semibold text-[#7E150F] shadow-[0_6px_18px_rgba(0,0,0,.35)]">{driver.text}</span>
        </div>
      )}
      {ui && rival && <Tag text={t('fog_rival')} className="top-[60px]" paper="bg-[#E9EEF2] text-[#1A2230]" />}
      {(!SHOT || Q.has('hint')) && <Hint text={t('hint_fog')} hidden={touched} toy="fog" bottom={hintTop} />}
      {OG && (
        <div className="pointer-events-none fixed left-[7%] top-1/2 flex w-[38%] -translate-y-1/2 flex-col justify-center gap-3 rounded-3xl bg-[#0E1420]/80 px-[3%] py-9 text-[#E9EEF2] shadow-[0_10px_30px_rgba(0,0,0,.4)] backdrop-blur-sm">
          <div className="text-[68px] font-extrabold leading-none tracking-tight">{t('name_fog')}</div>
          <div className="max-w-[17ch] text-[26px] leading-snug text-[#E9EEF2]/80">{t('fog_g2')}</div>
          <div className="mt-2 font-mono text-[18px] text-[#FFB45A]">fog.integ.life</div>
        </div>
      )}
      {ui && <MoreMenu current="fog" />}
    </>
  )
}
