import { usePaneActive } from '@renderer/hooks/usePaneActive'
import { useEffect, useMemo, useState } from 'react'
import { useTradeHistory } from '@renderer/contexts/TradeHistoryContext'
import { getTradingSession, subscribeTradingSession } from '@renderer/lib/tradingSession'
import { normalizeToMs } from '@renderer/lib/messageFormatting'
import { userDisplay } from '@renderer/lib/dupeDisplay'
import type { TradeItemDetail } from '@renderer/lib/tradeHistoryApi'

const DETECTION_LAG_MS = 10 * 60 * 1000

const short = (value: number): string => value.toFixed(1).replace(/\.0$/, '')

export const formatCompact = (value: number): string => {
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) return `$${short(abs / 1_000_000_000)}B`
  if (abs >= 1_000_000) return `$${short(abs / 1_000_000)}M`
  if (abs >= 1_000) return `$${short(abs / 1_000)}K`
  return `$${Math.round(abs).toLocaleString()}`
}

export function summarize(
  items: TradeItemDetail[],
  valueOf: (item: TradeItemDetail) => number | null
): { total: number; missing: number } {
  return items.reduce(
    (sum, item) => {
      const value = valueOf(item)
      if (value === null) sum.missing += 1
      else sum.total += value
      return sum
    },
    { total: 0, missing: 0 }
  )
}

const signed = (value: number): string => `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatCompact(value)}`

const toneOf = (value: number): string =>
  value > 0 ? 'text-status-success' : value < 0 ? 'text-status-error' : 'text-primary-text'

function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
}

function StatCard({
  label,
  value,
  detail,
  tone = 'text-primary-text'
}: {
  label: string
  value: string
  detail: React.ReactNode
  tone?: string
}): React.JSX.Element {
  return (
    <div className="min-w-0 rounded-xl border border-border-card bg-tertiary-bg p-3">
      <p className="truncate text-xs font-medium text-secondary-text">{label}</p>
      <p className={`mt-1 truncate text-lg font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-0.5 truncate text-xs text-tertiary-text" title={typeof detail === 'string' ? detail : undefined}>
        {detail}
      </p>
    </div>
  )
}

export function TradingSessionStats(): React.JSX.Element | null {
  const { isOwn, trades, hasMore, loadingMore, loadMore, itemValue, profiles } = useTradeHistory()
  const [session, setSession] = useState(getTradingSession)
  const [now, setNow] = useState(Date.now)
  const active = usePaneActive()

  useEffect(() => subscribeTradingSession(setSession), [])
  useEffect(() => {
    if (!session?.live || !active) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [session?.live, active])

  const stats = useMemo(() => {
    if (!session) return null
    const upper = session.live ? Infinity : session.end + DETECTION_LAG_MS
    const inSession = trades.filter((trade) => {
      const time = normalizeToMs(trade.last_time)
      return time >= session.start && time <= upper
    })
    let profit = 0
    let volume = 0
    let partial = false
    let up = 0
    let down = 0
    let itemsIn = 0
    let itemsOut = 0
    let best: { value: number; counterparty: string } | null = null
    const completed = inSession.filter((trade) => trade.status === 'completed')
    for (const trade of completed) {
      const gave = summarize(trade.items_given, itemValue)
      const got = summarize(trade.items_received, itemValue)
      const difference = got.total - gave.total
      profit += difference
      volume += got.total + gave.total
      partial ||= gave.missing + got.missing > 0
      itemsIn += trade.items_received.length
      itemsOut += trade.items_given.length
      if (difference > 0) up += 1
      if (difference < 0) down += 1
      if (!best || difference > best.value) best = { value: difference, counterparty: trade.counterparty_user_id }
    }
    return {
      completed: completed.length,
      pending: inSession.length - completed.length,
      profit,
      volume,
      partial,
      up,
      down,
      itemsIn,
      itemsOut,
      best
    }
  }, [session, trades, itemValue])

  const oldest = trades.length ? normalizeToMs(trades[trades.length - 1].last_time) : null
  const needsOlder = Boolean(isOwn && session && oldest !== null && oldest >= session.start && hasMore)
  useEffect(() => {
    if (needsOlder && !loadingMore) loadMore()
  }, [needsOlder, loadingMore, loadMore])

  if (!isOwn || !session || !stats) return null

  const elapsed = (session.live ? now : session.end) - session.start
  const breakdown = [
    stats.up && `${stats.up} up`,
    stats.down && `${stats.down} down`,
    stats.pending && `${stats.pending} pending`
  ].filter(Boolean)

  return (
    <section className="mb-5">
      <div className="mb-2 flex items-center gap-2">
        {session.live && <span className="h-2 w-2 shrink-0 rounded-full bg-status-success" />}
        <h3 className="text-sm font-semibold text-primary-text">
          {session.live ? 'Current trading session' : 'Last trading session'}
        </h3>
        <span className="truncate text-xs text-tertiary-text">
          {session.live ? 'In Trading now' : `Ended ${new Date(session.end).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`}
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2">
        <StatCard
          label="Profit"
          value={signed(stats.profit)}
          tone={toneOf(stats.profit)}
          detail={stats.partial ? 'Some items have no value yet' : 'Value received minus given'}
        />
        <StatCard
          label="Trades"
          value={String(stats.completed)}
          detail={breakdown.length ? breakdown.join(' · ') : 'None yet this session'}
        />
        <StatCard
          label="Best trade"
          value={stats.best ? signed(stats.best.value) : '-'}
          tone={stats.best ? toneOf(stats.best.value) : undefined}
          detail={stats.best ? `With ${userDisplay(profiles[stats.best.counterparty], stats.best.counterparty)}` : 'No trades yet'}
        />
        <StatCard
          label="Value traded"
          value={formatCompact(stats.volume)}
          detail={`${stats.itemsIn} in · ${stats.itemsOut} out`}
        />
        <StatCard
          label="Session time"
          value={formatDuration(elapsed)}
          detail={`Since ${new Date(session.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`}
        />
      </div>
    </section>
  )
}
