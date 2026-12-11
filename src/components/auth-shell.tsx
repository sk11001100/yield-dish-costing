import { Link } from '@tanstack/react-router'
import type { CSSProperties, ReactNode } from 'react'
import { Barcode, Lines, Roll, Stamp, Ticket } from '@/components/fx'
import { Logo } from '@/components/logo'

/** Two-column page for sign in / sign up: the form, and a costed order ticket on wide screens. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="relative flex flex-col px-5 py-6 sm:px-10">
        <Link to="/" className="self-start">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </div>
      <aside className="pad-lines relative hidden overflow-hidden border-l bg-[oklch(0.165_0.002_70)] lg:block">
        <div className="relative flex h-full flex-col justify-center px-16 py-16">
          <p className="display text-[72px] xl:text-[88px]">
            <Lines lines={['Know the cost', <span className="text-brand">before</span>, 'the invoice does.']} />
          </p>
          <SampleTicket />
        </div>
      </aside>
    </div>
  )
}

function SampleTicket() {
  const rows = [
    ['Short rib, bone-in', '300 g', '$10.78'],
    ['Red wine jus', '90 ml', '$1.46'],
    ['Yukon mash', '180 g', '$0.48'],
    ['Carrots, honey, thyme', '', '$0.26'],
  ] as const
  return (
    <Ticket className="print mt-12 w-full max-w-md rotate-[1.5deg]" style={{ animationDelay: '300ms' } as CSSProperties}>
      <div className="num flex justify-between text-[11.5px] text-ink-muted">
        <span>MAINS · 1 PORTION</span>
        <span>#0412 · 18:42</span>
      </div>
      <hr className="rule-dashed my-3 text-ink" />
      <p className="display text-[32px]">Braised short rib</p>
      <ul className="num mt-3 space-y-1.5 text-[13px]">
        {rows.map(([name, qty, cost]) => (
          <li key={name} className="flex gap-3">
            <span className="flex-1">{name}</span>
            <span className="w-12 text-right text-ink-muted">{qty}</span>
            <span className="w-14 text-right">{cost}</span>
          </li>
        ))}
      </ul>
      <hr className="rule-dashed my-3 text-ink" />
      <div className="flex items-baseline justify-between">
        <span className="display text-[22px]">Cost</span>
        <Roll value="$12.98" className="num text-[24px] font-bold" />
      </div>
      <div className="num mt-1 flex justify-between text-[12.5px]">
        <span>Menu price $36.00 · target 30%</span>
        <span className="font-bold text-[oklch(0.56_0.21_29)]">36.1%</span>
      </div>
      <Barcode className="mt-4" />
      <div className="absolute right-5 bottom-4 *:[animation-delay:1.8s]">
        <Stamp sub="reprice → $43.50">Over target</Stamp>
      </div>
    </Ticket>
  )
}
