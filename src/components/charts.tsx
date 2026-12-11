// Chart building blocks on Recharts. One series per chart: a 2px mint line over a soft gradient area,
// recessive axes, a hover crosshair with a tooltip, and an optional dashed reference line (a target).

import { useId, type ComponentProps, type ReactNode } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export const AXIS_TICK = { fontSize: 11.5, fill: 'var(--muted-foreground)', fontFamily: "'Geist Mono Variable', ui-monospace, monospace" }

export interface LinePoint {
  x: string
  y: number | null
}

export function ChartTooltip({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="rounded-lg border bg-popover/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <div className="text-muted-foreground">{label}</div>
      <div className="num mt-0.5 text-[13px] font-medium text-foreground">{value}</div>
    </div>
  )
}

export function TrendLine({
  data,
  formatY,
  formatX,
  reference,
  referenceLabel,
  height = 220,
  domain,
  step,
  tooltipLabel,
  ticks,
  color = 'var(--money)',
}: {
  data: LinePoint[]
  formatY: (v: number) => string
  formatX?: (x: string) => string
  reference?: number
  referenceLabel?: string
  height?: number
  domain?: ComponentProps<typeof YAxis>['domain']
  step?: boolean
  tooltipLabel?: (x: string) => ReactNode
  ticks?: number[]
  color?: string
}) {
  const gradientId = `area-${useId().replace(/:/g, '')}`
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 14, right: 28, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.22} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="x" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={formatX} minTickGap={16} dy={6} />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={64} tickFormatter={formatY} domain={domain ?? ['auto', 'auto']} ticks={ticks} />
          {reference !== undefined && (
            <ReferenceLine
              y={reference}
              stroke="var(--brand)"
              strokeOpacity={0.6}
              strokeDasharray="4 5"
              label={referenceLabel ? { value: referenceLabel, position: 'insideTopLeft', fontSize: 11.5, fill: 'var(--brand)' } : undefined}
            />
          )}
          <Tooltip
            cursor={{ stroke: 'var(--foreground)', strokeOpacity: 0.18 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length || payload[0].value === null || payload[0].value === undefined) return null
              return (
                <ChartTooltip
                  label={tooltipLabel ? tooltipLabel(String(label)) : formatX ? formatX(String(label)) : label}
                  value={formatY(Number(payload[0].value))}
                />
              )
            }}
          />
          <Area
            type={step ? 'stepAfter' : 'monotone'}
            dataKey="y"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            dot={{ r: 3, fill: 'var(--card)', stroke: color, strokeWidth: 2 }}
            activeDot={{ r: 5, fill: color, stroke: 'var(--card)', strokeWidth: 2 }}
            connectNulls
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
