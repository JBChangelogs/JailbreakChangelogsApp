import { useId, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ThemeIcon } from '@renderer/components/ui/theme-icon'
import { formatCompact } from '@renderer/lib/inventoryApi'
import { cn } from '@renderer/lib/utils'
import { FieldSelect } from './InventoryParts'
import { useInventory } from './InventoryContext'

type Point = { t: number; v: number; carried?: boolean; held?: boolean }

interface Metric {
  key: string
  label: string
  color: string
  format: (value: number) => string
  series: Point[]
  upIsBad?: boolean
}

const RANGES = [
  { value: '7', label: 'Last 7 days', short: '7d', days: 7 },
  { value: '30', label: 'Last 30 days', short: '30d', days: 30 },
  { value: '90', label: 'Last 90 days', short: '90d', days: 90 },
  { value: 'all', label: 'All time', short: 'all time', days: null }
] as const

const DAY = 86_400_000
const formatCount = (value: number): string => Math.round(value).toLocaleString()
const formatShortDate = (ts: number): string => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

const toSeries = (points: Point[]): Point[] => {
  const sorted = points.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v)).sort((a, b) => a.t - b.t)
  return sorted.filter((p, i) => sorted[i + 1]?.t !== p.t)
}

const sliceRange = (series: Point[], cutoff: number | null, now: number): Point[] => {
  const inRange = series.filter((p) => p.t <= now && (cutoff === null || p.t >= cutoff))
  const earlier = cutoff === null ? [] : series.filter((p) => p.t < cutoff)
  const before = earlier[earlier.length - 1]
  const points = before && cutoff !== null ? [{ t: cutoff, v: before.v, carried: true }, ...inRange] : inRange
  const last = points[points.length - 1]
  return last && last.t < now ? [...points, { t: now, v: last.v, held: true }] : points
}

const niceStep = (range: number): number => {
  if (range <= 0) return 1
  const rough = range / 5
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const fraction = rough / magnitude
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * magnitude
}

const yAxisFor = (values: number[]): { domain: [number, number]; ticks: number[] } => {
  const finite = values.filter(Number.isFinite)
  let min = 0
  let max = 1
  let step = 1
  if (finite.length > 0) {
    const baseMin = Math.max(0, Math.min(...finite))
    const baseMax = Math.max(baseMin, Math.max(...finite))
    const padding = Math.max(baseMax - baseMin, baseMax * 0.01, 1) * 0.08
    const paddedMin = Math.max(0, baseMin - padding)
    const paddedMax = baseMax + padding
    step = niceStep(paddedMax - paddedMin)
    min = Math.floor(paddedMin / step) * step
    max = Math.ceil(paddedMax / step) * step
    if (max <= min) {
      min = Math.max(0, min - step)
      max = min + 2 * step
    }
  }
  return { domain: [min, max], ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step) }
}

const timeAxisFor = (start: number, end: number): { domain: [number, number]; ticks: number[]; format: (ts: number) => string } => {
  const withYear = end - start > 300 * DAY
  return {
    domain: [start, end],
    ticks: Array.from({ length: 6 }, (_, i) => start + ((end - start) * i) / 5),
    format: (ts) => new Date(ts).toLocaleDateString(undefined, { month: 'short', ...(withYear ? { year: '2-digit' } : { day: 'numeric' }) })
  }
}

function DeltaChip({ points, format, upIsBad, rangeShort }: { points: Point[]; format: (v: number) => string; upIsBad?: boolean; rangeShort: string }): React.JSX.Element | null {
  if (points.length < 2) return null
  const delta = points[points.length - 1].v - points[0].v
  const color = delta === 0 ? 'var(--color-secondary-text)' : delta > 0 !== Boolean(upIsBad) ? 'var(--color-status-success)' : 'var(--color-status-error)'
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold tabular-nums" style={{ color }}>
      <ThemeIcon
        icon={delta === 0 ? 'heroicons:minus-20-solid' : delta > 0 ? 'heroicons:arrow-trending-up-20-solid' : 'heroicons:arrow-trending-down-20-solid'}
        className="h-3.5 w-3.5"
      />
      {delta === 0 ? (points.every((p) => p.v === points[0].v) ? 'No change' : '±0') : `${delta > 0 ? '+' : '-'}${format(Math.abs(delta))}`}
      <span className="hidden font-medium text-secondary-text @[11rem]:inline">· {rangeShort}</span>
    </span>
  )
}

function Sparkline({ data, color }: { data: Point[]; color: string }): React.JSX.Element {
  return (
    <div className="h-8">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, bottom: 2, left: 0, right: 0 }}>
          <XAxis hide dataKey="t" type="number" domain={['dataMin', 'dataMax']} />
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Area type="stepAfter" dataKey="v" stroke={color} strokeWidth={1.5} fill={color} fillOpacity={0.12} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function InventoryGraphs(): React.JSX.Element {
  const { networth, money } = useInventory()
  const [range, setRange] = useState('all')
  const [selected, setSelected] = useState('networth')
  const gradientId = `inventory-history-${useId().replace(/:/g, '')}`

  const metrics = useMemo<Metric[]>(() => {
    const snapshots = networth.filter((row) => row.snapshot_time)
    const at = (seconds: number): number => seconds * 1000
    const moneyPoints = money.length
      ? money.map((row) => ({ t: at(row.updated_at), v: row.money }))
      : snapshots.filter((row) => row.money != null).map((row) => ({ t: at(row.snapshot_time), v: row.money as number }))
    const list: Metric[] = [
      {
        key: 'networth',
        label: 'Networth',
        color: '#8b5cf6',
        format: formatCompact,
        series: toSeries(snapshots.map((row) => ({ t: at(row.snapshot_time), v: row.networth })))
      },
      { key: 'money', label: 'Money', color: '#10b981', format: formatCompact, series: toSeries(moneyPoints) },
      {
        key: 'duped',
        label: 'Duped Value',
        color: 'var(--color-status-error)',
        format: formatCompact,
        upIsBad: true,
        series: toSeries(snapshots.map((row) => ({ t: at(row.snapshot_time), v: row.duplicates_value ?? 0 })))
      },
      {
        key: 'items',
        label: 'Items',
        color: 'var(--color-button-info)',
        format: formatCount,
        series: toSeries(snapshots.map((row) => ({ t: at(row.snapshot_time), v: row.inventory_count })))
      }
    ]
    return list.filter((metric) => metric.series.length > 0 && (metric.key !== 'duped' || metric.series.some((p) => p.v)))
  }, [networth, money])

  if (metrics.length === 0) {
    return (
      <div className="rounded-lg border border-border-card bg-secondary-bg p-4">
        <div className="p-4 text-center">
          <h3 className="mb-2 text-xl font-semibold text-primary-text">No History Yet</h3>
          <p className="mx-auto max-w-md text-sm text-secondary-text">Charts will appear here once this inventory has been scanned.</p>
        </div>
      </div>
    )
  }

  const option = RANGES.find((r) => r.value === range) ?? RANGES[3]
  const now = Date.now()
  const cutoff = option.days === null ? null : now - option.days * DAY
  const active = metrics.find((metric) => metric.key === selected) ?? metrics[0]
  const points = sliceRange(active.series, cutoff, now)
  const yAxis = yAxisFor(points.map((p) => p.v))
  const xAxis = timeAxisFor(cutoff ?? points[0]?.t ?? now, now)
  const lastUpdate = active.series[active.series.length - 1]
  const noUpdates = cutoff !== null && lastUpdate.t < cutoff

  return (
    <div className="rounded-lg border border-border-card bg-secondary-bg p-4">
      <div className="space-y-4">
        <div className="flex flex-col gap-2 @2xl:flex-row @2xl:items-center @2xl:justify-between">
          <div>
            <h3 className="text-lg font-semibold text-primary-text">Inventory History</h3>
            <p className="text-xs text-secondary-text">Updates with each inventory scan. Select a card to chart it.</p>
          </div>
          <FieldSelect
            label="Select date range"
            value={range}
            groups={[{ options: RANGES.map((r) => ({ value: r.value, label: r.label })) }]}
            onChange={setRange}
            className="bg-tertiary-bg @2xl:w-40"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @2xl:grid-cols-[repeat(var(--cards),minmax(0,1fr))]" style={{ '--cards': metrics.length } as React.CSSProperties}>
          {metrics.map((metric) => {
            const ranged = sliceRange(metric.series, cutoff, now)
            const isSelected = metric.key === active.key
            return (
              <button
                key={metric.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelected(metric.key)}
                className={cn('flex gap-2.5 rounded-lg border bg-tertiary-bg p-2.5 text-left transition-colors', !isSelected && 'border-border-card hover:border-border-focus/60')}
                style={isSelected ? { borderColor: metric.color, backgroundColor: `color-mix(in srgb, ${metric.color} 12%, var(--color-tertiary-bg))` } : undefined}
              >
                <span className="w-1 shrink-0 rounded-full" style={{ backgroundColor: metric.color }} />
                <span className="@container min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-secondary-text uppercase">{metric.label}</span>
                  <span className="flex flex-col @[14rem]:flex-row @[14rem]:items-baseline @[14rem]:justify-between @[14rem]:gap-x-2">
                    <span className="truncate font-mono text-lg font-semibold text-primary-text tabular-nums">{metric.format(metric.series[metric.series.length - 1].v)}</span>
                    <DeltaChip points={ranged} format={metric.format} upIsBad={metric.upIsBad} rangeShort={option.short} />
                  </span>
                  {ranged.length > 1 && (
                    <span className="mt-1 block">
                      <Sparkline data={ranged} color={metric.color} />
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
        {noUpdates && (
          <p className="text-xs text-secondary-text">
            No updates in the {option.label.toLowerCase()} · last update {formatShortDate(lastUpdate.t)}
          </p>
        )}
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ left: 6, right: 6 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={active.color} stopOpacity={0.4} />
                  <stop offset="95%" stopColor={active.color} stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--color-border-card)" strokeOpacity={0.5} />
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={xAxis.domain}
                padding={{ left: 8, right: 8 }}
                ticks={xAxis.ticks}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={48}
                tick={{ fill: 'var(--color-secondary-text)', fontSize: 12 }}
                tickFormatter={(v: number) => xAxis.format(Number(v))}
              />
              <YAxis
                padding={{ top: 8, bottom: 8 }}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                width={56}
                domain={yAxis.domain}
                ticks={yAxis.ticks}
                tick={{ fill: 'var(--color-secondary-text)', fontSize: 12 }}
                tickFormatter={(v: number) => active.format(Number(v))}
              />
              <Tooltip
                cursor={false}
                isAnimationActive={false}
                content={({ active: shown, payload }) => {
                  const point = payload?.[0]?.payload as Point | undefined
                  if (!shown || !point) return null
                  const label = point.carried
                    ? 'Before this range'
                    : point.held
                      ? 'Now (since last update)'
                      : new Date(point.t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
                  return (
                    <div className="min-w-48 rounded-lg border border-border-card bg-secondary-bg/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
                      <div className="mb-1.5 font-medium text-primary-text">{label}</div>
                      <div className="flex w-full items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-secondary-text">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-xs" style={{ backgroundColor: active.color }} />
                          {active.label}
                        </span>
                        <span className="font-mono font-semibold text-primary-text tabular-nums">{point.v.toLocaleString()}</span>
                      </div>
                    </div>
                  )
                }}
              />
              <Area
                type="stepAfter"
                dataKey="v"
                fill={`url(#${gradientId})`}
                fillOpacity={1}
                stroke={active.color}
                strokeWidth={2.5}
                isAnimationActive={false}
                dot={(props: { cx?: number; cy?: number; index?: number }) =>
                  props.index === points.length - 1 ? (
                    <circle key="last" cx={props.cx} cy={props.cy} r={4} fill={active.color} stroke="var(--color-secondary-bg)" strokeWidth={2} />
                  ) : (
                    <g key={props.index} />
                  )
                }
                activeDot={{ r: 4, fill: active.color, stroke: 'var(--color-secondary-bg)', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
