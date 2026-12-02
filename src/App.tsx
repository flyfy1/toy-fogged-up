// Fogged Up / 起雾了 (fog.integ.life): a fogged bus window on a winter evening at rush hour. Wipe it and draw; the water
// you push aside runs down through your drawing; the fog grows back, thinner where fingers have been, and that is how
// the last passenger's 「不想上班」 shows.
import { useEffect, useRef, useState } from 'react'
import { Hint } from './components/Hint'
import { MoreMenu } from './components/MoreMenu'
import { applyMeta, locale, t, tx, type Key } from './i18n'
import { landing, parseWords, stats, syncWordsToUrl, wordsFromUrl } from './share'
import { Tag } from './components/Tag'
import { type GameApi, startGame } from './game'

const Q = new URLSearchParams(location.search)
const SHOT = Q.get('shot')
const OG = SHOT === 'og'
const CJK = locale === 'zh-CN' || locale === 'ja'
/** the box takes up to 8 CJK or 16 Latin characters a line, two lines */
const MAX = 16

const fit = (w: string) => {
  const cjk = /[　-鿿＀-￯]/.test(w)
  return [...w].slice(0, cjk ? 8 : 16).join('')
}

/** the sender's words become the last passenger's message; otherwise the default, which goes by language */
function messageOf(words: string[]) {
  if (words.length) return words.slice(0, 2).map(fit).join('\n')
  return t('fog_ghost')
}

type Line = { text: string; id: number; ms: number }

export default function App() {
  const host = useRef<HTMLDivElement>(null)
  const game = useRef<GameApi | null>(null)
  const [initial] = useState(() => wordsFromUrl(MAX).slice(0, 2))
  const [text, setText] = useState(() => initial.join(' '))
  const [touched, setTouched] = useState(false)
  const [line, setLine] = useState<Line | null>(null)
  const [rival, setRival] = useState(false)
  const [card, setCard] = useState('')
  const urlTimer = useRef<number | undefined>(undefined)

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
    const signs = {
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
              const cd = await m.makeCard('fog', { snap: game.current!.snapshot(), data: { s: 6, h: 2, d: 3 } })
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
        onSign(stop) {
          oneLine(`fog_s${stop}` as Key)
        },
        onCat() {
          oneLine('fog_g6')
        },
        onSill() {
          if (SHOT === 'drips') oneLine('fog_g3')
        },
      },
      { message: messageOf(initial), cjk: CJK || /[　-鿿]/.test(initial.join('')), signs, notice: ['请勿将头手伸出窗外', 'Keep head and hands inside'] },
    )
    game.current = g
    if (landing.recipient && initial.length && !SHOT) setRival(true)
    if (SHOT === 'ghost' || SHOT === 'ghost2') setLine(null)
    return () => {
      window.clearTimeout(timer)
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
      {ui && rival && <Tag text={t('fog_rival')} className="top-[60px]" paper="bg-[#E9EEF2] text-[#1A2230]" />}
      {(!SHOT || Q.has('hint')) && <Hint text={t('hint_fog')} hidden={touched} toy="fog" />}
      {ui && <MoreMenu current="fog" />}
    </>
  )
}
