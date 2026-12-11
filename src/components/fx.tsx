// Small pieces of the "pass" look shared by the landing page and the app: rolling digits, tickets, stamps,
// headline reveals and the panel light. All motion respects prefers-reduced-motion (see styles.css).

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { cn } from '@/lib/utils'

/**
 * A number whose digits roll like a mechanical counter when the value changes.
 * The real value is the element's text (for copy, screen readers and tests); the rolling digits are drawn by CSS.
 * `animateIn` also rolls the digits up from zero when the element first appears.
 */
export function Roll({ value, className, animateIn = true }: { value: string; className?: string; animateIn?: boolean }) {
  const chars = [...value]
  let digitIndex = 0
  return (
    <span className={cn('relative inline-block whitespace-nowrap', className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className={cn('inline-flex', animateIn && 'roll-in')}>
        {chars.map((c, i) => {
          // Keyed from the right, so "$9.80" -> "$10.20" keeps the cents columns in place.
          const key = chars.length - i
          if (c >= '0' && c <= '9') {
            const style = { '--d': c, '--i': digitIndex++ } as CSSProperties
            return <span key={key} className="roll-d" data-d={c} style={style} />
          }
          // Drawn by CSS too, so the element's text is only the sr-only value.
          return <span key={key} className="whitespace-pre after:content-[attr(data-c)]" data-c={c === ' ' ? ' ' : c} />
        })}
      </span>
    </span>
  )
}

/** A headline whose lines slide up from behind a mask, one after another. */
export function Lines({ lines, className }: { lines: ReactNode[]; className?: string }) {
  return (
    <span className={cn('line-in', className)}>
      {lines.map((l, i) => (
        <span key={i}>
          <span style={{ '--i': i } as CSSProperties}>{l}</span>
        </span>
      ))}
    </span>
  )
}

/** A thermal-paper ticket with punched edges. The shadow sits on a wrapper because the punch mask would cut it off. */
export function Ticket({
  children,
  className,
  innerClassName,
  style,
  small,
}: {
  children: ReactNode
  className?: string
  innerClassName?: string
  style?: CSSProperties
  /** Finer punched edges, for small tickets in lists. */
  small?: boolean
}) {
  return (
    <div className={cn(small ? 'drop-shadow-[0_10px_16px_oklch(0_0_0/0.45)]' : 'drop-shadow-[0_26px_40px_oklch(0_0_0/0.55)]', className)} style={style}>
      <div className={cn('ticket px-6 pt-7 pb-8', innerClassName)} style={small ? ({ '--tooth': '4px', '--pitch': '12px' } as CSSProperties) : undefined}>
        {children}
      </div>
    </div>
  )
}

/** The barcode printed at the foot of a ticket (decorative). */
export function Barcode({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 28" className={cn('h-7 w-44 text-ink', className)} aria-hidden="true">
      {Array.from({ length: 46 }, (_, k) => (
        <rect key={k} x={k * 4.3} y="0" width={k % 3 === 0 ? 2.2 : k % 5 === 0 ? 1.6 : 1} height="28" fill="currentColor" />
      ))}
    </svg>
  )
}

/** A rubber stamp in red (or green) ink. Give it a new `key` to stamp it again. */
export function Stamp({
  children,
  sub,
  tone = 'warn',
  rotate = -12,
  className,
}: {
  children: ReactNode
  sub?: ReactNode
  tone?: 'warn' | 'good'
  rotate?: number
  className?: string
}) {
  return (
    <span
      className={cn(
        'stamp-in pointer-events-none inline-block rounded-[5px] border-[3px] px-3 py-1.5 text-center leading-none mix-blend-multiply',
        tone === 'warn' ? 'border-[oklch(0.56_0.21_29)] text-[oklch(0.56_0.21_29)]' : 'border-[oklch(0.52_0.13_145)] text-[oklch(0.52_0.13_145)]',
        className,
      )}
      style={{ '--stamp-rot': `${rotate}deg` } as CSSProperties}
    >
      <span className="display block text-[22px]">{children}</span>
      {sub && <span className="num mt-1 block text-[11px] font-semibold">{sub}</span>}
    </span>
  )
}

/** True once the element has been scrolled into view (stays true). */
export function useInView<T extends Element>(options?: { rootMargin?: string; threshold?: number }): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || inView) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true)
          io.disconnect()
        }
      },
      { rootMargin: options?.rootMargin ?? '0px 0px -15% 0px', threshold: options?.threshold ?? 0.2 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [inView, options?.rootMargin, options?.threshold])
  return [ref, inView]
}

export function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduce(mq.matches)
    const on = () => setReduce(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduce
}

/**
 * Lets every `.surface` panel catch a little light on its border under the cursor (see the surface utility).
 * Installed once, from the root document.
 */
export function useSurfaceGlow() {
  useEffect(() => {
    if (window.matchMedia('(hover: none)').matches) return
    let current: HTMLElement | null = null
    const onMove = (e: PointerEvent) => {
      const target = e.target instanceof Element ? (e.target.closest('.surface') as HTMLElement | null) : null
      if (current && current !== target) current.style.setProperty('--glow', '0')
      current = target
      if (!target) return
      const r = target.getBoundingClientRect()
      target.style.setProperty('--mx', `${e.clientX - r.left}px`)
      target.style.setProperty('--my', `${e.clientY - r.top}px`)
      target.style.setProperty('--glow', '1')
    }
    const onLeave = () => {
      current?.style.setProperty('--glow', '0')
      current = null
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [])
}
