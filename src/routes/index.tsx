import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, ChefHat, CookingPot, Eye, FileDown, ShieldCheck, Store, TriangleAlert } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DishImage } from '@/components/dish-image'
import { Barcode, Lines, Roll, Stamp, Ticket, useInView, usePrefersReducedMotion } from '@/components/fx'
import { Logo } from '@/components/logo'
import { PriceRipple } from '@/components/price-ripple'
import { Button } from '@/components/ui/button'
import { viewerQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Yield · Dish costing for restaurants and cafés' }] }),
  component: Landing,
})

const fmt = (cents: number) => `$${(cents / 100).toFixed(2)}`

function Landing() {
  const { data: viewer } = useQuery(viewerQuery)
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-5">
          <Link to="/">
            <Logo />
          </Link>
          <div className="label hidden items-center gap-7 md:flex">
            <a href="#ripple" className="transition-colors hover:text-foreground">
              How it works
            </a>
            <a href="#features" className="transition-colors hover:text-foreground">
              Features
            </a>
            <a href="#teams" className="transition-colors hover:text-foreground">
              Teams
            </a>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {viewer ? (
              <Button asChild size="sm" className="wide text-[12px]">
                <Link to="/dashboard">
                  Open Yield <ArrowRight />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
                  <Link to="/sign-in">Sign in</Link>
                </Button>
                <Button asChild size="sm" className="wide text-[12px]">
                  <Link to="/sign-in">Try the demo</Link>
                </Button>
              </>
            )}
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="pad-lines relative">
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-5 pt-16 pb-24 sm:pt-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div>
            <p className="label rise text-brand">Recipe costing for restaurants and cafés</p>
            <h1 className="display mt-6 text-[72px] sm:text-[108px] xl:text-[120px]">
              <Lines lines={['Every plate', <span className="text-brand">costed</span>, 'to the cent.']} />
            </h1>
            <p className="rise mt-8 max-w-md text-[17px] leading-relaxed text-muted-foreground" style={{ '--i': 4 } as CSSProperties}>
              Yield costs every dish from what you actually pay your suppliers, after trimming, down to the spoon of sauce. When a price list
              lands, it tells you which plates stopped paying their way.
            </p>
            <div className="rise mt-9 flex flex-wrap items-center gap-5" style={{ '--i': 5 } as CSSProperties}>
              <Button asChild size="lg" className="hard-shadow wide h-13 rounded-sm px-7 text-[13px]">
                <Link to="/sign-in">
                  Try the demo kitchen <ArrowRight />
                </Link>
              </Button>
              <Link to="/sign-up" className="label underline-offset-4 hover:text-foreground hover:underline">
                Create an account
              </Link>
            </div>
          </div>
          <HeroTicket />
        </div>
      </section>

      <PriceBand />

      {/* The ripple */}
      <section id="ripple" className="mx-auto max-w-7xl scroll-mt-20 px-5 pt-28 pb-24">
        <div className="reveal grid gap-6 lg:grid-cols-2 lg:items-end">
          <h2 className="display text-[56px] sm:text-[88px]">
            One invoice.
            <br />
            <span className="text-brand">Every dish</span> recalculated.
          </h2>
          <p className="max-w-md text-[16px] leading-relaxed text-muted-foreground lg:justify-self-end">
            Watch a supplier change a price. It runs through the ingredient, into the batch recipes that use it, and onto every plate. Dishes
            pushed over target say so, with the price that fixes it.
          </p>
        </div>
        <PriceRipple className="mt-20" />
      </section>

      <PlateStory />

      {/* Features */}
      <section id="features" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-28">
        <div className="reveal flex flex-wrap items-end justify-between gap-6">
          <h2 className="display text-[56px] sm:text-[88px]">
            Invoice to <span className="text-brand">menu price</span>
          </h2>
          <p className="label">Six things it does for you</p>
        </div>
        <div className="mt-14 grid gap-3 md:grid-cols-6">
          <Feature n={1} className="md:col-span-3" title="Ingredients as you buy them" body="Enter the pack the way the supplier sells it. Yield works out the cost of each usable gram, after trimming.">
            {(on) => <SalmonDemo on={on} />}
          </Feature>
          <Feature n={2} className="md:col-span-3" title="Recipes inside recipes" body="Build a house sauce or a dough once and use it in any dish. Costs and allergens roll up through every level.">
            {(on) => <TreeDemo on={on} />}
          </Feature>
          <Feature n={3} className="md:col-span-2" title="Supplier price lists" body="CSV or Excel. Matched by item code or name, previewed, then applied in one go.">
            {(on) => <DiffDemo on={on} />}
          </Feature>
          <Feature n={4} className="md:col-span-2" title="Menu engineering" body="Stars, plowhorses, puzzles and dogs, from your sales and real margins.">
            {(on) => <MatrixDemo on={on} />}
          </Feature>
          <Feature n={5} className="md:col-span-2" title="Costing sheets" body="A one-page PDF for every dish, for the pass or the accountant. CSV and Excel too.">
            {(on) => <SheetDemo on={on} />}
          </Feature>
          <Feature n={6} className="md:col-span-6" title="What-if, before it happens" body="“Beef up 15%.” See which dishes fall below target, and what they’d need to cost, without touching your real prices.">
            {(on) => <WhatIfDemo on={on} />}
          </Feature>
        </div>
      </section>

      {/* The kitchen */}
      <section className="mx-auto grid max-w-7xl items-center gap-16 px-5 pb-28 lg:grid-cols-2">
        <div className="reveal relative">
          <DishImage
            image="landing-chef-tablet"
            name="A chef checking dish costs on a tablet in a restaurant kitchen"
            className="relative aspect-[4/5] w-full rounded-md object-cover"
          />
          <Ticket className="absolute -right-2 bottom-10 w-64 rotate-[3deg] sm:-right-10" innerClassName="px-5 pt-6 pb-7">
            <p className="num text-[11px] text-ink-muted">MAINS · #0388</p>
            <p className="display mt-2 text-[26px]">Pan-roasted salmon</p>
            <hr className="rule-dashed my-3 text-ink" />
            <div className="num flex justify-between text-[13px]">
              <span>Cost</span>
              <span>$8.85</span>
            </div>
            <div className="num flex justify-between text-[13px]">
              <span>Price</span>
              <span>$31.00</span>
            </div>
            <div className="num mt-1 flex justify-between text-[15px] font-bold">
              <span>Food cost</span>
              <span>28.5%</span>
            </div>
            <Stamp tone="good" rotate={-8} className="absolute top-4 right-3">
              On target
            </Stamp>
          </Ticket>
        </div>
        <div className="reveal">
          <p className="label text-brand">Built for the pass</p>
          <h2 className="display mt-5 text-[56px] sm:text-[80px]">
            Numbers your chef can <span className="text-brand">cook with</span>
          </h2>
          <p className="mt-6 max-w-lg text-[16px] leading-relaxed text-muted-foreground">
            Costs are worked out the way kitchens actually buy and cook: by the case, by the bunch, after trimming, in cups or grams. The
            editor updates as you type, so tweaking a portion is a conversation, not a spreadsheet job.
          </p>
          <ul className="mt-8 border-t">
            {[
              'Any unit on any line: grams, ounces, cups, each, dozen',
              'Yield after trimming, density and weight per piece',
              'The 14 major allergens, rolled up from every ingredient',
              'Every price change kept as history, with who made it',
            ].map((t, i) => (
              <li key={t} className="flex items-baseline gap-4 border-b py-3.5 text-[14.5px]">
                <span className="num text-[12px] text-brand">0{i + 1}</span>
                <span className="text-muted-foreground">{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Teams */}
      <section id="teams" className="mx-auto max-w-7xl scroll-mt-20 px-5 pb-28">
        <div className="reveal flex flex-wrap items-end justify-between gap-6">
          <h2 className="display text-[56px] sm:text-[88px]">
            Who sees <span className="text-brand">what</span>
          </h2>
          <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground">
            Your chef can cost recipes and update prices without seeing your margins. Your bookkeeper can read everything and change nothing.
          </p>
        </div>
        <div className="mt-12 grid gap-3 md:grid-cols-3">
          {(
            [
              [Store, 'Owner', 'Everything: costs, menu prices, margins, menu engineering, team and settings.'],
              [ChefHat, 'Chef', 'Ingredients, recipes and supplier imports. Sees costs, never selling prices or margins.'],
              [Eye, 'Viewer', 'Reads everything the owner sees. Can’t change a thing.'],
            ] as const
          ).map(([Icon, role, body]) => (
            <div key={role} className="surface reveal rounded-md p-7">
              <div className="flex items-center justify-between">
                <p className="display text-[44px]">{role}</p>
                <Icon className="size-6 text-brand" />
              </div>
              <hr className="rule-dashed my-5 text-border-strong" />
              <p className="text-[14.5px] leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
        <p className="label mt-6 flex items-center gap-2">
          <ShieldCheck className="size-4 text-money" /> Checked on the server for every request, not just hidden in the browser
        </p>
      </section>

      {/* Closing call to action */}
      <section className="bg-brand text-ink">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-10 px-5 py-24">
          <h2 className="display reveal text-[64px] sm:text-[120px]">
            See it with
            <br />a real menu.
          </h2>
          <div className="max-w-sm">
            <p className="text-[16px] leading-relaxed text-ink/80">
              Harbor Street Kitchen is a sample bistro with 12 dishes and six months of supplier prices. Import a price list and watch the
              margins move.
            </p>
            <Link
              to="/sign-in"
              className="wide mt-7 inline-flex h-13 items-center gap-2 rounded-sm bg-ink px-7 text-[13px] text-paper shadow-[4px_4px_0_var(--paper)] transition-transform hover:-translate-0.5 active:translate-0.5"
            >
              Try the demo kitchen <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="label mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-8">
          <Logo className="text-foreground" />
          <span>Costing sheets, CSV and Excel exports included</span>
          <span>Sample data is fictional</span>
        </div>
      </footer>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------ */
/* Hero: an order ticket prints, its cost rolls up, and it gets stamped. Then the next dish.          */
/* ------------------------------------------------------------------------------------------------ */

const HERO_DISHES = [
  {
    name: 'Braised short rib',
    course: 'Mains',
    no: '0412',
    time: '18:42',
    price: 3600,
    target: 0.3,
    suggested: 4350,
    lines: [
      ['Short rib, bone-in', '300 g', 1078],
      ['Red wine jus', '90 ml', 146],
      ['Yukon mash', '180 g', 48],
      ['Carrots, honey, thyme', '', 26],
    ],
  },
  {
    name: 'Pan-roasted salmon',
    course: 'Mains',
    no: '0413',
    time: '18:44',
    price: 3100,
    target: 0.3,
    suggested: null,
    lines: [
      ['Salmon fillet, trimmed', '180 g', 667],
      ['Beurre blanc', '60 ml', 92],
      ['Fingerling potatoes', '150 g', 71],
      ['Haricots verts', '80 g', 55],
    ],
  },
  {
    name: 'Seared sea scallops',
    course: 'Starters',
    no: '0414',
    time: '18:47',
    price: 2400,
    target: 0.3,
    suggested: 3100,
    lines: [
      ['Sea scallops, U10', '4 ea', 780],
      ['Cauliflower purée', '70 g', 62],
      ['Brown butter', '15 g', 35],
      ['Capers, herbs, lemon', '', 52],
    ],
  },
] as const

function HeroTicket() {
  const reduce = usePrefersReducedMotion()
  const [i, setI] = useState(0)
  useEffect(() => {
    if (reduce) return
    const t = window.setInterval(() => setI((x) => (x + 1) % HERO_DISHES.length), 7000)
    return () => window.clearInterval(t)
  }, [reduce])
  const d = HERO_DISHES[i]!
  const cost = d.lines.reduce((s, l) => s + l[2], 0)
  const fc = cost / d.price
  const over = fc > d.target

  return (
    <div className="relative mx-auto w-full max-w-[440px] rise" style={{ '--i': 3 } as CSSProperties}>
      {/* the printer */}
      <div className="relative z-10 flex h-11 items-center justify-between rounded-md border border-border-strong bg-raised px-4">
        <span className="label">Pass printer · Harbor Street</span>
        <span className="live-dot size-2 rounded-full bg-money" />
      </div>
      <div className="relative z-10 mx-3 h-1.5 rounded-b-sm bg-black" />
      <div key={i} className="print relative -mt-1 mx-5 origin-top">
        <Ticket innerClassName="px-6 pt-7 pb-9">
          <div className="num flex justify-between text-[11.5px] text-ink-muted">
            <span>{d.course.toUpperCase()} · 1 PORTION</span>
            <span>
              #{d.no} · {d.time}
            </span>
          </div>
          <hr className="rule-dashed my-3 text-ink" />
          <p className="display text-[34px]">{d.name}</p>
          <ul className="num mt-3 space-y-1.5 text-[13px]">
            {d.lines.map(([name, qty, c]) => (
              <li key={name} className="flex gap-3">
                <span className="flex-1 truncate">{name}</span>
                <span className="w-12 text-right text-ink-muted">{qty}</span>
                <span className="w-14 text-right">{fmt(c)}</span>
              </li>
            ))}
          </ul>
          <hr className="rule-dashed my-3 text-ink" />
          <div className="flex items-baseline justify-between">
            <span className="display text-[22px]">Cost</span>
            <Roll value={fmt(cost)} className="num text-[24px] font-bold" />
          </div>
          <div className="num mt-1 flex justify-between text-[12.5px]">
            <span>Menu price {fmt(d.price)} · target {Math.round(d.target * 100)}%</span>
            <span className={cn('font-bold', over && 'text-[oklch(0.56_0.21_29)]')}>{(fc * 100).toFixed(1)}%</span>
          </div>
          <Barcode className="mt-4" />
          <div className="absolute right-4 bottom-4">
            <span className="inline-block *:[animation-delay:1.5s]">
              {over ? (
                <Stamp sub={`reprice → ${fmt(d.suggested ?? 0)}`}>Over target</Stamp>
              ) : (
                <Stamp tone="good" rotate={-9}>
                  On target
                </Stamp>
              )}
            </span>
          </div>
        </Ticket>
      </div>
      <div className="mt-5 flex justify-center gap-1.5">
        {HERO_DISHES.map((x, k) => (
          <button
            key={x.name}
            type="button"
            aria-label={x.name}
            onClick={() => setI(k)}
            className={cn('h-1 rounded-full transition-all', k === i ? 'w-8 bg-brand' : 'w-3 bg-white/20 hover:bg-white/40')}
          />
        ))}
      </div>
    </div>
  )
}

/** A red band of recent price moves sliding past, like the display over a pass. */
function PriceBand() {
  const items = [
    ['Short rib', '+9.9%'],
    ['Large eggs', '−12.0%'],
    ['Ribeye', '+9.9%'],
    ['Sea scallops', '+6.2%'],
    ['Heavy cream', '+4.1%'],
    ['Dark chocolate', '+8.8%'],
    ['Olive oil', '+5.5%'],
    ['Lemons', '−3.0%'],
  ]
  const row = (
    <div className="flex shrink-0 items-center">
      {items.map(([n, v]) => (
        <Fragment key={n}>
          <span className="display px-6 text-[34px] whitespace-nowrap">
            {n} <span className="num text-[26px] font-bold">{v}</span>
          </span>
          <span className="text-[22px]">✶</span>
        </Fragment>
      ))}
    </div>
  )
  return (
    <div className="relative z-10 -my-2 -rotate-[1.2deg] overflow-hidden border-y-2 border-ink bg-brand py-3 text-ink" aria-hidden="true">
      <div className="marquee">
        {row}
        {row}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------ */
/* One plate, taken apart: scroll the steps while the ticket beside them builds up.                  */
/* ------------------------------------------------------------------------------------------------ */

const PLATE_LINES = [
  { name: 'Short rib, bone-in', qty: '300 g', cents: 1078, batch: false },
  { name: 'Red wine jus', qty: '90 ml', cents: 146, batch: true },
  { name: 'Yukon mash', qty: '180 g', cents: 48, batch: true },
  { name: 'Carrots, honey, thyme', qty: '1 portion', cents: 26, batch: false },
]

const PLATE_STEPS: { title: string; body: string }[] = [
  {
    title: 'Start from the invoice',
    body: 'Short rib arrives in 20 lb cases at $189.00. Bone and trim are weighed once, so Yield knows what a usable gram really costs.',
  },
  {
    title: 'Add Monday’s sauce',
    body: 'The jus is its own batch recipe, with chicken stock inside it. Its cost per millilitre flows into every dish that uses it.',
  },
  {
    title: 'Any unit you cook in',
    body: 'Grams of mash, a pinch of thyme, one carrot. Each line converts itself to the unit the ingredient was bought in.',
  },
  {
    title: 'The plate: $12.98',
    body: 'Down to the cent, with the 14 allergens rolled up from every ingredient and every batch recipe inside it.',
  },
  {
    title: 'And it’s too cheap',
    body: 'At $36.00 the food cost is 36.1%, over the 30% target. To hit it, the menu price should be $43.50.',
  },
]

function PlateStory() {
  const [active, setActive] = useState(0)
  const stepRefs = useRef<(HTMLLIElement | null)[]>([])

  // The active step is the last one whose top has passed the middle of the screen (robust to fast scrolling).
  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const mid = window.innerHeight * 0.55
      let next = 0
      stepRefs.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top < mid) next = i
      })
      setActive(next)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const shown = Math.min(active + 1, PLATE_LINES.length)
  const total = PLATE_LINES.slice(0, shown).reduce((s, l) => s + l.cents, 0)
  const priced = active >= 4

  return (
    <section id="plate" className="pad-lines relative scroll-mt-16 border-y bg-[oklch(0.165_0.002_70)]">
      <div className="mx-auto max-w-7xl px-5 pt-28">
        <p className="label text-brand">How a plate is costed</p>
        <h2 className="display reveal mt-5 text-[56px] sm:text-[88px]">
          One plate, <span className="text-brand">taken apart</span>
        </h2>
      </div>
      <div className="mx-auto grid max-w-7xl gap-10 px-5 pb-28 lg:grid-cols-2 lg:gap-24">
        <div className="lg:sticky lg:top-24 lg:h-[calc(100dvh-8rem)] lg:pt-12">
          <Ticket className="mx-auto max-w-[460px] -rotate-[1.5deg]" innerClassName="px-7 pt-8 pb-10">
            <div className="num flex justify-between text-[11.5px] text-ink-muted">
              <span>MAINS · 1 PORTION</span>
              <span>COSTING · #0412</span>
            </div>
            <hr className="rule-dashed my-3 text-ink" />
            <p className="display text-[40px]">Braised short rib</p>
            <ul className="mt-4 space-y-3">
              {PLATE_LINES.map((l, i) => {
                const on = i < shown
                return (
                  <li key={l.name} className={cn('num text-[13px] transition-all duration-500', on ? 'opacity-100' : 'opacity-20')}>
                    <div className="flex items-center gap-3">
                      {l.batch && <CookingPot className="size-3.5 text-brand" />}
                      <span className="flex-1 truncate">{l.name}</span>
                      <span className="w-20 text-right whitespace-nowrap text-ink-muted">{l.qty}</span>
                      <span className="w-14 text-right">{fmt(l.cents)}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 bg-paper-line/50">
                      <div className="h-1.5 bg-ink transition-[width] duration-700 ease-out" style={{ width: on ? `${Math.max(2, (l.cents / 1298) * 100)}%` : '0%' }} />
                    </div>
                  </li>
                )
              })}
            </ul>
            <hr className="rule-dashed my-4 text-ink" />
            <div className="flex items-baseline justify-between">
              <span className="display text-[26px]">Cost per plate</span>
              <Roll value={fmt(total)} animateIn={false} className="num text-[30px] font-bold" />
            </div>
            <div className={cn('num mt-2 flex justify-between text-[13px] transition-opacity duration-500', priced ? 'opacity-100' : 'opacity-20')}>
              <span>$36.00 menu price · 30% target</span>
              <span className="font-bold">36.1%</span>
            </div>
            {priced && (
              <div className="absolute right-6 bottom-20">
                <Stamp sub="reprice → $43.50">Over target</Stamp>
              </div>
            )}
          </Ticket>
        </div>

        <ol className="lg:pt-[16vh] lg:pb-[12vh]">
          {PLATE_STEPS.map((s, i) => (
            <li
              key={s.title}
              ref={(el) => {
                stepRefs.current[i] = el
              }}
              data-step={i}
              className={cn('border-t py-10 transition-opacity duration-500 lg:min-h-[50vh]', active === i ? 'opacity-100' : 'opacity-30')}
            >
              <span className={cn('num text-[13px] transition-colors', active === i ? 'text-brand' : 'text-muted-foreground')}>STEP 0{i + 1}</span>
              <h3 className="display mt-4 text-[48px] sm:text-[60px]">{s.title}</h3>
              <p className="mt-4 max-w-md text-[16px] leading-relaxed text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------------------------------------ */
/* Feature cards: each little demo plays when the card scrolls into view.                           */
/* ------------------------------------------------------------------------------------------------ */

function Feature({ n, title, body, children, className }: { n: number; title: string; body: string; children: (on: boolean) => ReactNode; className?: string }) {
  const [ref, on] = useInView<HTMLDivElement>()
  return (
    <div ref={ref} className={cn('surface reveal relative flex flex-col rounded-md p-6', className)}>
      <div className="flex items-baseline justify-between">
        <span className="num text-[12px] text-brand">0{n}</span>
        <h3 className="display text-[26px]">{title}</h3>
      </div>
      <div className="mt-5 flex min-h-32 items-center rounded-sm border border-dashed border-border-strong bg-background/60 p-4">
        <div className="w-full">{children(on)}</div>
      </div>
      <p className="mt-4 text-[14px] leading-relaxed text-muted-foreground">{body}</p>
    </div>
  )
}

const delay = (ms: number) => ({ transitionDelay: `${ms}ms` }) as CSSProperties

function SalmonDemo({ on }: { on: boolean }) {
  const chips = ['Whole salmon 10 lb · $92.50', '55% usable']
  return (
    <div className="num flex flex-wrap items-center gap-2 text-[12.5px]">
      {chips.map((c, i) => (
        <Fragment key={c}>
          <span className={cn('rounded-sm border bg-raised px-2 py-1 transition-all duration-700', on ? 'opacity-100' : 'translate-y-1 opacity-0')} style={delay(i * 450)}>
            {c}
          </span>
          <ArrowRight className={cn('size-3.5 text-brand transition-opacity duration-500', on ? 'opacity-100' : 'opacity-0')} style={delay(i * 450 + 250)} />
        </Fragment>
      ))}
      <span className={cn('rounded-sm bg-money px-2 py-1 font-bold text-ink transition-all duration-700', on ? 'opacity-100' : 'opacity-0')} style={delay(900)}>
        <Roll value={on ? '$37.08' : '$00.00'} animateIn={false} /> / kg
      </span>
    </div>
  )
}

function TreeDemo({ on }: { on: boolean }) {
  const rows = [
    { depth: 0, name: 'Braised short rib', value: '$12.98' },
    { depth: 1, name: 'Red wine jus', value: '$1.46', batch: true },
    { depth: 2, name: 'Chicken stock · 3 L', value: '$0.31' },
    { depth: 1, name: 'Yukon mash', value: '$0.48', batch: true },
  ]
  return (
    <div className="num space-y-1.5 text-[12.5px]">
      {rows.map((r, i) => (
        <div
          key={r.name}
          className={cn('flex items-center gap-2 transition-all duration-700', on ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0')}
          style={{ paddingLeft: r.depth * 18, ...delay(i * 220) }}
        >
          {r.depth > 0 && <span className="text-muted-foreground">└</span>}
          {r.batch && <CookingPot className="size-3.5 text-brand" />}
          <span className={cn(r.depth === 0 ? 'font-bold text-foreground' : 'text-muted-foreground')}>{r.name}</span>
          <span className="ml-auto">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

function DiffDemo({ on }: { on: boolean }) {
  const rows = [
    { name: 'Ribeye', from: '$199.20', to: '$219.00', change: '+9.9%' },
    { name: 'Short rib', from: '$189.00', to: '$207.80', change: '+9.9%' },
    { name: 'Large eggs', from: '$52.50', to: '$46.20', change: '−12.0%', good: true },
  ]
  return (
    <div className="num space-y-2 text-[12px]">
      {rows.map((r, i) => (
        <div key={r.name} className="flex items-center gap-2">
          <span className="flex-1 truncate text-muted-foreground">{r.name}</span>
          <span className="relative text-muted-foreground/70">
            {r.from}
            <span className={cn('absolute top-1/2 left-0 h-0.5 w-full origin-left bg-brand transition-transform duration-500', on ? 'scale-x-100' : 'scale-x-0')} style={delay(300 + i * 300)} />
          </span>
          <Roll value={on ? r.to : r.from} animateIn={false} />
          <span className={cn('w-12 text-right transition-opacity duration-500', r.good ? 'text-money' : 'text-destructive', on ? 'opacity-100' : 'opacity-0')} style={delay(700 + i * 300)}>
            {r.change}
          </span>
        </div>
      ))}
    </div>
  )
}

function MatrixDemo({ on }: { on: boolean }) {
  const dots = [
    { x: 78, y: 22, star: true },
    { x: 64, y: 30, star: true },
    { x: 70, y: 44, star: true },
    { x: 88, y: 64 },
    { x: 62, y: 72 },
    { x: 24, y: 34 },
    { x: 32, y: 74 },
    { x: 18, y: 84 },
  ]
  return (
    <div className="relative mx-auto aspect-[16/10] w-full max-w-60 border border-border-strong">
      <div className={cn('absolute top-0 right-0 h-1/2 w-1/2 bg-money/15 transition-opacity duration-1000', on ? 'opacity-100' : 'opacity-0')} style={delay(900)} />
      <div className="absolute inset-y-0 left-1/2 w-px border-l border-dashed border-white/20" />
      <div className="absolute inset-x-0 top-1/2 h-px border-t border-dashed border-white/20" />
      <span className="label absolute top-1.5 right-2 text-[9.5px] text-money">Stars</span>
      <span className="label absolute bottom-1.5 left-2 text-[9.5px]">Dogs</span>
      {dots.map((d, i) => (
        <span
          key={i}
          className={cn('absolute size-2.5 -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ease-[cubic-bezier(0.2,0.8,0.2,1)]', d.star ? 'bg-money' : 'bg-foreground/60')}
          style={{ left: on ? `${d.x}%` : '50%', top: on ? `${d.y}%` : '50%', opacity: on ? 1 : 0, ...delay(i * 70) }}
        />
      ))}
    </div>
  )
}

function SheetDemo({ on }: { on: boolean }) {
  return (
    <div className="relative mx-auto h-28 w-28">
      {[2, 1, 0].map((n) => (
        <div
          key={n}
          className="absolute inset-0 rounded-sm bg-paper p-2.5 shadow-lg transition-transform duration-1000 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
          style={{ transform: on ? `translate(${n * 10}px, ${-n * 6}px) rotate(${n * 4}deg)` : 'none', ...delay(n * 120) }}
        >
          <div className="h-1.5 w-12 bg-ink" />
          <div className="mt-2 space-y-1">
            {[80, 64, 72, 56, 68].map((w) => (
              <div key={w} className="flex justify-between">
                <div className="h-1 bg-ink/25" style={{ width: `${w}%` }} />
                <div className="h-1 w-3 bg-ink/40" />
              </div>
            ))}
          </div>
          <div className="mt-2 h-3 bg-brand/70" />
          <FileDown className="mt-2 size-3 text-ink/50" />
        </div>
      ))}
    </div>
  )
}

/** "Beef +15%": a slider that moves on its own, the burger's food cost rolling and crossing the target. */
function WhatIfDemo({ on }: { on: boolean }) {
  const [pct, setPct] = useState(0)
  useEffect(() => {
    if (!on) return
    let raf = 0
    let start = 0
    const tick = (t: number) => {
      if (!start) start = t
      // ease up to 15% over 2.4 s, hold, ease back down, repeat
      const cycle = ((t - start) % 7000) / 7000
      const phase = cycle < 0.35 ? cycle / 0.35 : cycle < 0.7 ? 1 : 1 - (cycle - 0.7) / 0.3
      const eased = phase < 0.5 ? 2 * phase * phase : 1 - (-2 * phase + 2) ** 2 / 2
      setPct(Math.round(eased * 15))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [on])

  // Burger: $5.38 cost at $19.00, of which $2.53 is beef.
  const burger = (538 + Math.round(253 * (pct / 100))) / 1900
  const dishes = [
    { name: 'Harbor Street burger', fc: burger, over: burger > 0.3 },
    { name: 'Braised short rib', fc: (1298 + Math.round(1078 * (pct / 100))) / 3600, over: true },
    { name: 'Pan-roasted salmon', fc: 0.285, over: false },
  ]
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)] md:items-center">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="label">All beef</span>
          <span className="display text-[40px] text-brand">+{pct}%</span>
        </div>
        <div className="relative mt-3 h-2 bg-white/[0.08]">
          <div className="absolute inset-y-0 left-0 bg-brand" style={{ width: `${(pct / 20) * 100}%` }} />
          <div className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 border-2 border-ink bg-paper" style={{ left: `${(pct / 20) * 100}%` }} />
        </div>
        <div className="num mt-2 flex justify-between text-[11px] text-muted-foreground">
          <span>0%</span>
          <span>+20%</span>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {dishes.map((d) => (
          <div key={d.name} className={cn('rounded-sm border px-3 py-3 transition-colors duration-500', d.over ? 'border-destructive/50 bg-destructive-soft' : 'bg-raised')}>
            <p className="truncate text-[12.5px] text-muted-foreground">{d.name}</p>
            <div className="mt-1 flex items-center gap-1.5">
              <span className={cn('display text-[30px] transition-colors duration-500', d.over ? 'text-destructive' : 'text-foreground')}>{(d.fc * 100).toFixed(1)}%</span>
              {d.over && <TriangleAlert className="size-4 text-destructive" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
