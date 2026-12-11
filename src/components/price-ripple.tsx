// The landing page's hero: a living picture of what Yield does. Every few seconds a supplier price changes,
// a pulse of light runs from the price list through the ingredient (and the batch recipe that uses it)
// into each dish, and the dishes' food cost rolls to its new value. Dishes pushed over target turn coral and
// get a suggested price. Numbers follow the same rules as the app (yield after trimming, cost per usable kg).

import { ArrowDown, ArrowUp, CookingPot } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DishImage } from '@/components/dish-image'
import { Roll, usePrefersReducedMotion } from '@/components/fx'
import { cn } from '@/lib/utils'

type NodeId = 'sup-beef' | 'sup-fish' | 'sup-dairy' | 'ing-rib' | 'ing-salmon' | 'ing-butter' | 'prep-beurre' | 'dish-rib' | 'dish-salmon' | 'dish-scallops'

const HOP_MS = 700
const STEP_MS = 5200
const TARGET = 0.32

/** The three supplier items that change, each toggling between its old and new price. */
const EVENTS = [
  { supplier: 'sup-beef', ingredient: 'ing-rib', name: 'Bellwether Meats', item: 'Short rib, 20 lb case', base: 18900, next: 20780, unitBase: 2083, unitNext: 2291 },
  { supplier: 'sup-fish', ingredient: 'ing-salmon', name: 'Harbor Seafood', item: 'Whole salmon, 10 lb', base: 9250, next: 10175, unitBase: 3708, unitNext: 4079 },
  { supplier: 'sup-dairy', ingredient: 'ing-butter', name: 'Cascade Dairy', item: 'Butter, 36 × 1 lb', base: 14200, next: 12780, unitBase: 870, unitNext: 783 },
] as const satisfies readonly { supplier: NodeId; ingredient: NodeId; [k: string]: unknown }[]

const EDGES: [NodeId, NodeId][] = [
  ['sup-beef', 'ing-rib'],
  ['sup-fish', 'ing-salmon'],
  ['sup-dairy', 'ing-butter'],
  ['ing-rib', 'dish-rib'],
  ['ing-salmon', 'dish-salmon'],
  ['ing-butter', 'prep-beurre'],
  ['prep-beurre', 'dish-salmon'],
  ['prep-beurre', 'dish-scallops'],
]

/** Dishes: cost per plate in cents, and how much each supplier change moves it. */
const DISHES = [
  { id: 'dish-rib', name: 'Braised short rib', image: 'braised-short-rib', price: 3800, cost: 1184, delta: [97, 0, 0] },
  { id: 'dish-salmon', name: 'Pan-roasted salmon', image: 'pan-roasted-salmon', price: 3100, cost: 885, delta: [0, 67, -6] },
  { id: 'dish-scallops', name: 'Seared sea scallops', image: 'seared-scallops', price: 2900, cost: 910, delta: [0, 0, -6] },
] as const satisfies readonly { id: NodeId; [k: string]: unknown }[]

const BEURRE = { cost: 92, delta: -6 } // beurre blanc, per 60 ml portion

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`
const pct = (x: number) => `${(x * 100).toFixed(1)}%`
const suggested = (cost: number) => Math.ceil(cost / TARGET / 50 - 1e-9) * 50
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** When (ms after the price changes) the pulse reaches each node downstream of a supplier. */
function arrivals(from: NodeId): Map<NodeId, number> {
  const at = new Map<NodeId, number>([[from, 0]])
  const queue: NodeId[] = [from]
  while (queue.length) {
    const n = queue.shift()!
    for (const [a, b] of EDGES) {
      if (a !== n) continue
      const t = at.get(a)! + HOP_MS
      if (!at.has(b) || at.get(b)! < t) {
        at.set(b, t)
        queue.push(b)
      }
    }
  }
  return at
}

type State = { step: number; ev: number; prev: boolean[]; next: boolean[]; elapsed: number }

export function PriceRipple({ className }: { className?: string }) {
  const reduce = usePrefersReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef(new Map<NodeId, HTMLElement>())
  const [paths, setPaths] = useState<{ from: NodeId; to: NodeId; d: string }[]>([])
  const [running, setRunning] = useState(false)
  const [s, setS] = useState<State>({ step: -1, ev: -1, prev: [false, false, false], next: [false, false, false], elapsed: 1e9 })
  const loop = useRef({ step: -1, next: [false, false, false] })

  // Measure the nodes and draw the connecting curves.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const measure = () => {
      const box = root.getBoundingClientRect()
      const out: { from: NodeId; to: NodeId; d: string }[] = []
      for (const [from, to] of EDGES) {
        const a = nodeRefs.current.get(from)?.getBoundingClientRect()
        const b = nodeRefs.current.get(to)?.getBoundingClientRect()
        if (!a || !b || !a.width || !b.width) continue
        const x1 = a.right - box.left
        const y1 = a.top + a.height / 2 - box.top
        const x2 = b.left - box.left
        const y2 = b.top + b.height / 2 - box.top
        const dx = Math.max(30, (x2 - x1) * 0.5)
        out.push({ from, to, d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}` })
      }
      setPaths(out)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(root)
    return () => ro.disconnect()
  }, [])

  // Only animate while the hero is on screen and the tab is visible.
  useEffect(() => {
    const root = rootRef.current
    if (!root || reduce) return
    let inView = false
    const update = () => setRunning(inView && document.visibilityState === 'visible')
    const io = new IntersectionObserver(([e]) => {
      inView = !!e?.isIntersecting
      update()
    })
    io.observe(root)
    document.addEventListener('visibilitychange', update)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [reduce])

  // The loop: change one supplier price per step, cycling beef, salmon, butter (up, then back down).
  useEffect(() => {
    if (!running) return
    const timers: number[] = []
    const startStep = (step: number) => {
      const ev = step % EVENTS.length
      const event = EVENTS[ev]!
      const prev = loop.current.next
      const next = [...prev]
      next[ev] = !next[ev]
      loop.current = { step, next }
      setS({ step, ev, prev, next, elapsed: 0 })
      const at = arrivals(event.supplier)
      const times = new Set<number>()
      for (const t of at.values()) {
        times.add(t)
        times.add(t + 2200)
      }
      for (const t of times) timers.push(window.setTimeout(() => setS((cur) => (cur.step === step ? { ...cur, elapsed: t } : cur)), t))
      timers.push(window.setTimeout(() => startStep(step + 1), STEP_MS))
    }
    timers.push(window.setTimeout(() => startStep(loop.current.step + 1), loop.current.step < 0 ? 1400 : 600))
    return () => timers.forEach(clearTimeout)
  }, [running])

  const event = s.ev >= 0 ? EVENTS[s.ev]! : null
  const at = useMemo(() => (event ? arrivals(event.supplier) : new Map<NodeId, number>()), [event])
  const reached = (id: NodeId) => (at.has(id) ? at.get(id)! <= s.elapsed : true)
  const hot = (id: NodeId) => at.has(id) && at.get(id)! <= s.elapsed && s.elapsed < at.get(id)! + 2200
  const toggles = (id: NodeId) => (at.has(id) && !reached(id) ? s.prev : s.next)
  // Direction of the current change: up (saffron) or down (mint).
  const up = event ? s.next[s.ev] === event.next > event.base : true

  const setRef = (id: NodeId) => (el: HTMLElement | null) => {
    if (el) nodeRefs.current.set(id, el)
    else nodeRefs.current.delete(id)
  }

  const dishView = DISHES.map((d) => {
    const t = toggles(d.id)
    const cost = d.cost + d.delta.reduce<number>((sum, x, i) => sum + (t[i] ? x : 0), 0)
    const fc = cost / d.price
    return { ...d, costNow: cost, fc, over: fc > TARGET + 1e-9 }
  })
  const overCount = dishView.filter((d) => d.over).length

  return (
    <div className={cn('relative', className)}>
      {/* Ticker: what just happened */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted-foreground">
        <span className="inline-flex items-center gap-2 text-foreground">
          <span className="live-dot size-1.5 rounded-full bg-money text-money" />
          Live · Harbor Street Kitchen
        </span>
        <span className="hidden h-3 w-px bg-white/15 sm:block" />
        <span key={s.step} className="rise min-w-0 truncate">
          {event ? (
            <>
              {event.name} price list ·{' '}
              <span className={up ? 'text-brand' : 'text-money'}>
                {event.item.split(',')[0]} {up ? '+' : '−'}
                {Math.abs(((event.next - event.base) / event.base) * 100).toFixed(1)}%
              </span>{' '}
              · {plural([...at.keys()].filter((k) => k.startsWith('dish')).length, 'dish', 'dishes')} recalculated
            </>
          ) : (
            'Waiting for the next price list…'
          )}
        </span>
        <span className="ml-auto num">
          <span className={cn('transition-colors', overCount ? 'text-destructive' : 'text-money')}>{overCount}</span> of 3 over target
        </span>
      </div>

      <div ref={rootRef} className="relative grid grid-cols-1 gap-4 md:mt-10 md:grid-cols-[1.05fr_0.9fr_0.8fr_1.25fr] md:gap-10">
        {/* Connections */}
        <svg className="pointer-events-none absolute inset-0 hidden size-full overflow-visible md:block" aria-hidden="true">
          <defs>
            <filter id="pulse-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {paths.map((p) => {
            const lit = hot(p.to) && at.has(p.from)
            return (
              <path
                key={`${p.from}-${p.to}`}
                d={p.d}
                fill="none"
                strokeWidth={1.25}
                className="transition-[stroke] duration-700"
                stroke={lit ? (up ? 'oklch(0.67 0.215 34 / 0.65)' : 'oklch(0.8 0.15 138 / 0.55)') : 'oklch(1 0 0 / 0.1)'}
              />
            )
          })}
          {event &&
            paths
              .filter((p) => at.has(p.from) && at.has(p.to))
              .map((p) => (
                <path
                  key={`${s.step}-${p.from}-${p.to}`}
                  d={p.d}
                  pathLength={1}
                  fill="none"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  filter="url(#pulse-glow)"
                  className="pulse-path"
                  stroke={up ? 'oklch(0.74 0.2 40)' : 'oklch(0.86 0.15 138)'}
                  style={{ animationDelay: `${at.get(p.from)}ms` }}
                />
              ))}
        </svg>

        {/* Column 1: supplier prices */}
        <Column title="Supplier prices">
          {EVENTS.map((e, i) => {
            const isNext = toggles(e.supplier)[i]
            const changed = isNext !== false
            return (
              <Node key={e.supplier} nodeRef={setRef(e.supplier)} hot={hot(e.supplier)} up={up}>
                <p className="truncate text-[12px] text-muted-foreground">{e.name}</p>
                <p className="mt-0.5 truncate text-[13px]">{e.item}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <Roll value={money(isNext ? e.next : e.base)} animateIn={false} className="num text-[15px]" />
                  {changed && (
                    <span className={cn('num inline-flex items-center text-[11px]', e.next > e.base ? 'text-brand' : 'text-money')}>
                      {e.next > e.base ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
                      {Math.abs(((e.next - e.base) / e.base) * 100).toFixed(1)}%
                    </span>
                  )}
                </div>
              </Node>
            )
          })}
        </Column>

        {/* Column 2: ingredients */}
        <Column title="Per usable kg" className="max-md:hidden">
          {EVENTS.map((e, i) => (
            <Node key={e.ingredient} nodeRef={setRef(e.ingredient)} hot={hot(e.ingredient)} up={up} compact>
              <p className="truncate text-[13px]">{['Short rib', 'Salmon · 55% yield', 'Butter'][i]}</p>
              <Roll value={money(toggles(e.ingredient)[i] ? e.unitNext : e.unitBase)} animateIn={false} className="num mt-1 text-[14px] text-muted-foreground" />
            </Node>
          ))}
        </Column>

        {/* Column 3: batch recipe */}
        <Column title="Batch recipe" className="justify-end pb-18 max-md:hidden">
          <Node nodeRef={setRef('prep-beurre')} hot={hot('prep-beurre')} up={up} compact>
            <p className="flex items-center gap-1.5 truncate text-[13px]">
              <CookingPot className="size-3.5 shrink-0 text-brand" /> Beurre blanc
            </p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              <Roll value={money(BEURRE.cost + (toggles('prep-beurre')[2] ? BEURRE.delta : 0))} animateIn={false} className="num text-[14px]" /> / 60 ml
            </p>
          </Node>
        </Column>

        {/* Column 4: dishes */}
        <Column title="Dishes · food cost">
          {dishView.map((d) => {
            const max = 0.5
            return (
              <Node key={d.id} nodeRef={setRef(d.id)} hot={hot(d.id)} up={up} warn={d.over} className="flex items-center gap-3 p-2.5">
                <DishImage image={d.image} name={d.name} className="size-12 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-[13px]">{d.name}</p>
                    <Roll value={pct(d.fc)} animateIn={false} className={cn('display text-[22px] leading-none transition-colors duration-500', d.over ? 'text-destructive' : 'text-foreground')} />
                  </div>
                  <div className="relative mt-2 h-1 rounded-full bg-white/[0.07]">
                    <div
                      className={cn('absolute inset-y-0 left-0 rounded-full transition-[width,background-color] duration-1000 ease-out', d.over ? 'bg-destructive' : 'bg-money/80')}
                      style={{ width: `${Math.min(1, d.fc / max) * 100}%` }}
                    />
                    <div className="absolute -top-1 h-3 w-px bg-brand/80" style={{ left: `${(TARGET / max) * 100}%` }} />
                  </div>
                  <p className="mt-1.5 h-4 text-[11.5px] text-muted-foreground">
                    {d.over ? (
                      <span key="over" className="rise inline-block">
                        Over target · suggested <span className="num text-money">{money(suggested(d.costNow))}</span>
                      </span>
                    ) : (
                      <span key="ok" className="rise inline-block">
                        <span className="num">{money(d.costNow)}</span> cost · <span className="num">{money(d.price)}</span> price
                      </span>
                    )}
                  </p>
                </div>
              </Node>
            )
          })}
        </Column>
      </div>
    </div>
  )
}

function Column({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('relative flex flex-col gap-3', className)}>
      <p className="label md:absolute md:-top-7">{title}</p>
      {children}
    </div>
  )
}

function Node({
  nodeRef,
  hot,
  up,
  warn,
  compact,
  className,
  children,
}: {
  nodeRef: (el: HTMLElement | null) => void
  hot: boolean
  up: boolean
  warn?: boolean
  compact?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      ref={nodeRef}
      className={cn(
        'relative rounded-md border bg-card transition-[border-color,box-shadow] duration-700',
        compact ? 'px-3 py-2.5' : 'px-3.5 py-3',
        hot && warn && 'border-destructive/60 shadow-[0_0_0_3px_oklch(0.68_0.2_27/0.14),0_0_36px_-6px_oklch(0.68_0.2_27/0.5)]',
        hot && !warn && up && 'border-brand/50 shadow-[0_0_0_3px_oklch(0.67_0.215_34/0.14),0_0_32px_-6px_oklch(0.67_0.215_34/0.5)]',
        hot && !warn && !up && 'border-money/45 shadow-[0_0_0_3px_oklch(0.8_0.15_138/0.1),0_0_32px_-6px_oklch(0.8_0.15_138/0.4)]',
        !hot && warn && 'border-destructive/35',
        className,
      )}
    >
      {children}
    </div>
  )
}
