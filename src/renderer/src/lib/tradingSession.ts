export const TRADING_PLACE_ID = '9780994092'

const STORAGE_KEY = 'tradingSession'
const REJOIN_GRACE_MS = 15 * 60 * 1000
const TOUCH_INTERVAL_MS = 60 * 1000

export interface TradingSession {
  start: number
  end: number
  live: boolean
}

function read(): TradingSession | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as TradingSession | null
    if (!parsed || typeof parsed.start !== 'number' || typeof parsed.end !== 'number') return null
    return { start: parsed.start, end: parsed.end, live: false }
  } catch {
    return null
  }
}

let current = read()
const listeners = new Set<(session: TradingSession | null) => void>()

function save(next: TradingSession): void {
  current = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {}
  for (const listener of listeners) listener(next)
}

export function updateTradingSession(placeId: string | null, joinedAt: string | null, now = Date.now()): void {
  if (placeId === TRADING_PLACE_ID) {
    const parsed = joinedAt ? Date.parse(joinedAt) : NaN
    const joined = Number.isFinite(parsed) && parsed <= now ? parsed : now
    const resume = current && joined - current.end < REJOIN_GRACE_MS
    save({ start: resume && current ? Math.min(current.start, joined) : joined, end: now, live: true })
    return
  }
  if (current?.live) save({ start: current.start, end: now, live: false })
}

if (typeof window !== 'undefined') {
  setInterval(() => {
    if (current?.live) save({ ...current, end: Date.now() })
  }, TOUCH_INTERVAL_MS)
}

export function getTradingSession(): TradingSession | null {
  return current
}

export function subscribeTradingSession(listener: (session: TradingSession | null) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
