'use client'
import { useSyncExternalStore } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import type { BarChartDatum } from './CategoryBarChart'

// See CategoryBarChart.tsx for why these are hardcoded hex rather than
// Tailwind classes — identical reasoning, same tokens.
const MIST = '#e5e7eb'
const SLATE = '#475569'

// Hoisted so the no-op subscribe isn't recreated on every render (matches the
// NOOP_SUBSCRIBE pattern in HeaderSearch.tsx / useOnlineStatus).
const NOOP_SUBSCRIBE = () => () => {}

export default function RankedBarChart({
  data,
  color,
  valueLabel,
  ariaLabel,
}: {
  data: BarChartDatum[]
  color: string
  valueLabel: string
  ariaLabel: string
}) {
  // See CategoryBarChart.tsx — reads reduced-motion once on the client via
  // useSyncExternalStore (server snapshot false) with a no-op subscribe, to
  // preserve the original read-once behavior without a setState-in-effect.
  const reducedMotion = useSyncExternalStore(
    NOOP_SUBSCRIBE,
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false
  )

  return (
    <div
      className="w-full"
      style={{ height: Math.max(data.length * 40, 120) }}
      role="img"
      aria-label={ariaLabel}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={MIST} horizontal={false} />
          <XAxis
            type="number"
            stroke={SLATE}
            tick={{ fontSize: 11 }}
            tickFormatter={(value: number) => value.toLocaleString()}
          />
          <YAxis type="category" dataKey="label" stroke={SLATE} tick={{ fontSize: 11 }} width={140} />
          <Tooltip
            formatter={(value: unknown): [string, string] => [
              typeof value === 'number' ? value.toLocaleString() : String(value),
              valueLabel,
            ]}
            contentStyle={{ borderRadius: 12, borderColor: MIST, fontSize: 12 }}
          />
          <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} maxBarSize={24} isAnimationActive={!reducedMotion} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
