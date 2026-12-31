import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@renderer/contexts/AuthContext'
import { useRealtime } from '@renderer/contexts/RealtimeContext'
import { useTabState, useTabTitle } from '@renderer/contexts/TabsContext'
import { useCurrentUser } from '@renderer/hooks/useCurrentUser'
import { useItems } from '@renderer/hooks/useItems'
import { dupesApi, DupeUserNotFoundError } from '@renderer/lib/dupesApi'
import {
  formatScanQueueWait,
  inventoryApi,
  InventoryNotFoundError,
  type DiscordConnection,
  type InventoryData,
  type MoneySnapshot,
  type NetworthSnapshot
} from '@renderer/lib/inventoryApi'
import { userDisplay } from '@renderer/lib/dupeDisplay'
import type { RobloxUserSummary } from '@shared/dupe'
import type { Item } from '@shared/item'

export const MAX_VALUE_RANGE = 50_000_000

export type InventoryTab = 'items' | 'breakdown' | 'copies' | 'graphs' | 'comments'

const RECENT_KEY = 'jbcl:inventory.recent'
const readRecent = (): string[] => {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

export interface InventoryFilters {
  search: string
  category: string
  sort: string
  advanced: boolean
  original: boolean
  nonOriginal: boolean
  signed: boolean
  limited: boolean
  seasonal: boolean
  excludeObtainables: boolean
  tradable: boolean
  untradable: boolean
  hideDuplicates: boolean
  missing: boolean
  range: [number, number]
}

const DEFAULT_FILTERS: InventoryFilters = {
  search: '',
  category: '',
  sort: 'created-desc',
  advanced: false,
  original: false,
  nonOriginal: false,
  signed: false,
  limited: false,
  seasonal: false,
  excludeObtainables: false,
  tradable: false,
  untradable: false,
  hideDuplicates: false,
  missing: false,
  range: [0, MAX_VALUE_RANGE]
}

type Lookup =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string; robloxId?: string }
  | { status: 'ready'; data: InventoryData }

export type ScanStatus = 'idle' | 'connecting' | 'scanning' | 'completed' | 'error'
export type ScanPhase = 'connecting' | 'requested' | 'queued' | 'retrying' | 'user_found' | 'bot_joined' | 'scanning' | 'completed' | 'error'

export interface ScanState {
  status: ScanStatus
  phase?: ScanPhase
  message?: string
  progress?: number
  error?: string
  queuePosition?: number
}

interface InventoryContextValue {
  lookup: Lookup
  data: InventoryData | null
  items: Item[]
  itemsById: Map<number, Item>
  networth: NetworthSnapshot[]
  money: MoneySnapshot[]
  discord: DiscordConnection | null
  profiles: Record<string, RobloxUserSummary>
  ownRobloxId: string | null
  isOwn: boolean
  savedId: string | null
  filters: InventoryFilters
  setFilters: (update: Partial<InventoryFilters>) => void
  search: (input: string) => void
  reload: () => void
  fetchProfiles: (ids: string[]) => void
  displayName: (id: string) => string
  scan: ScanState
  startScan: () => void
  tab: InventoryTab
  setTab: (tab: InventoryTab) => void
  recent: string[]
  clearRecent: () => void
}

const InventoryContext = createContext<InventoryContextValue | null>(null)

export function useInventory(): InventoryContextValue {
  const value = useContext(InventoryContext)
  if (!value) throw new Error('useInventory must be used inside InventoryProvider')
  return value
}

interface ScanEventData {
  message?: string
  attempt?: number
  total_attempts?: number
  scan?: { user_id?: string | number } | null
  user_id?: string | number
}

const decode = (message: string): string => {
  try {
    return decodeURIComponent(message)
  } catch {
    return message
  }
}

function scanRequestError(status: number, detail: unknown): string {
  if (status === 401) return 'Please log in again to scan your inventory.'
  if (status === 400) return 'Link your Roblox account to scan your inventory.'
  if (status === 403) return 'Supporter III is required for on-demand scans.'
  if (status === 409) return 'You have a recent scan. Please wait before requesting another scan.'
  return typeof detail === 'string' && detail ? detail : 'Failed to request scan'
}

function useScan(userId: string | null, enabled: boolean, token: string | null, onCompleted: () => void): [ScanState, () => void] {
  const [scan, setScan] = useState<ScanState>({ status: 'idle' })
  const { subscribe } = useRealtime()
  const statusRef = useRef(scan.status)
  statusRef.current = scan.status
  const completedRef = useRef(onCompleted)
  completedRef.current = onCompleted

  const update = useCallback((status: ScanStatus, phase: ScanPhase, message: string, progress?: number) => {
    setScan((prev) => ({ ...prev, status, phase, message, error: undefined, progress: progress ?? prev.progress }))
  }, [])
  const fail = useCallback((error: string) => setScan((prev) => ({ ...prev, status: 'error', phase: 'error', error, progress: undefined })), [])

  const apply = useCallback(
    (action: string, data: ScanEventData) => {
      const msg = decode(data.message ?? '')
      const lower = msg.toLowerCase()
      switch (action) {
        case 'scan_retry':
          update('scanning', 'retrying', data.attempt ? `${msg} - Retrying (${data.attempt}/${data.total_attempts})` : msg, 5)
          return
        case 'scan_requested':
          update('scanning', 'requested', msg || 'Scan requested', 10)
          return
        case 'scan_queued':
          update('scanning', 'queued', 'Queued for scan', 90)
          return
        case 'scan_failed':
          fail(msg || 'Failed to request scan')
          return
        case 'scan_update':
          if (lower.includes('not found')) fail('User not found in game. Please join a trade server and try again.')
          else if (lower.includes('server full')) fail('Server Full')
          else if (lower.includes('user found')) update('scanning', 'user_found', msg, 50)
          else if (lower.includes('bot joined server')) update('scanning', 'bot_joined', msg, 75)
          else update('scanning', 'scanning', msg || 'Scanning in progress...')
      }
    },
    [update, fail]
  )

  useEffect(() => {
    if (!enabled || !userId) return
    return subscribe(({ action, data }) => {
      const payload = (data ?? {}) as ScanEventData
      if (action === 'inventory_scanned') {
        if (String(payload.user_id) !== userId) return
        completedRef.current()
        if (statusRef.current === 'scanning') update('completed', 'completed', 'Scan completed successfully!', 100)
        return
      }
      if (!action?.startsWith('scan_') || String(payload.scan?.user_id) !== userId) return
      apply(action, payload)
    })
  }, [enabled, userId, subscribe, apply, update])

  useEffect(() => {
    if (!enabled || !token) return
    const controller = new AbortController()
    fetch(inventoryApi.scanUrl(token), { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return
        const active = (await res.json().catch(() => null)) as { last_event?: string | null; last_message?: string | null } | null
        update('scanning', 'requested', 'Scan in progress...', 10)
        if (active?.last_event) apply(`scan_${active.last_event}`, { message: active.last_message ?? undefined })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [enabled, token, update, apply])

  useEffect(() => {
    if (!userId || scan.status !== 'scanning' || scan.phase !== 'queued') return
    let stale = false
    inventoryApi
      .queuePosition(userId)
      .then((queue) => {
        if (stale || !queue) return
        setScan((prev) => ({
          ...prev,
          queuePosition: queue.position,
          message: `Position: ${queue.position}. Expected delay: ${formatScanQueueWait(queue.delay)}`
        }))
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [userId, scan.status, scan.phase])

  const start = useCallback(async () => {
    if (statusRef.current === 'scanning' || statusRef.current === 'connecting') return
    setScan({ status: 'connecting', phase: 'connecting' })
    if (!token) {
      fail('Please log in again to scan your inventory.')
      return
    }
    try {
      const res = await fetch(inventoryApi.scanUrl(token), { method: 'POST' })
      const body = (await res.json().catch(() => null)) as { detail?: unknown } | null
      if (res.ok) {
        setScan((prev) => (prev.status === 'connecting' ? { ...prev, status: 'scanning', phase: 'requested', message: prev.message ?? 'Scan requested' } : prev))
        return
      }
      const detail = body?.detail as { scan?: unknown } | undefined
      if (res.status === 409 && detail?.scan) {
        update('scanning', 'requested', 'Scan already in progress', 10)
        return
      }
      fail(scanRequestError(res.status, body?.detail))
    } catch {
      fail('Failed to reach the scan service. Please try again.')
    }
  }, [token, fail, update])

  return [scan, () => void start()]
}

export function InventoryProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { items } = useItems()
  const { user } = useCurrentUser()
  const { token } = useAuth()
  const ownRobloxId = user?.roblox?.roblox_id ? String(user.roblox.roblox_id) : null
  const [savedId, setSavedId] = useTabState<string | null>('inventory.user', null)
  const [lookup, setLookup] = useState<Lookup>({ status: 'idle' })
  const [networth, setNetworth] = useState<NetworthSnapshot[]>([])
  const [money, setMoney] = useState<MoneySnapshot[]>([])
  const [discord, setDiscord] = useState<DiscordConnection | null>(null)
  const [profiles, setProfiles] = useState<Record<string, RobloxUserSummary>>({})
  const [filters, setFilterState] = useState<InventoryFilters>(DEFAULT_FILTERS)
  const generation = useRef(0)
  const [tab, setTab] = useTabState<InventoryTab>('inventory.tab', 'items')
  const [recent, setRecent] = useState<string[]>(readRecent)
  const remember = useCallback((robloxId: string) => {
    setRecent((prev) => {
      const next = [robloxId, ...prev.filter((id) => id !== robloxId)].slice(0, 12)
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      } catch {
      }
      return next
    })
  }, [])
  const clearRecent = useCallback(() => {
    setRecent([])
    try {
      localStorage.removeItem(RECENT_KEY)
    } catch {
    }
  }, [])
  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])

  const fetchProfiles = useCallback((ids: string[]) => {
    const missing = [...new Set(ids)].filter(Boolean)
    if (missing.length === 0) return
    for (let i = 0; i < missing.length; i += 100) {
      dupesApi
        .fetchUsersBatch(missing.slice(i, i + 100))
        .then((batch) => setProfiles((prev) => ({ ...prev, ...batch })))
        .catch(() => {})
    }
  }, [])

  useEffect(() => {
    fetchProfiles(readRecent())
  }, [fetchProfiles])

  const load = useCallback(
    (robloxId: string, quiet = false) => {
      const id = ++generation.current
      setSavedId(robloxId)
      if (!quiet) {
        setLookup({ status: 'loading' })
        setNetworth([])
        setMoney([])
        setDiscord(null)
        setFilterState(DEFAULT_FILTERS)
      }
      inventoryApi
        .get(robloxId)
        .then((data) => {
          if (id !== generation.current) return
          setLookup({ status: 'ready', data })
          remember(data.user_id)
          const owners = [...data.data, ...data.duplicates].map((item) => item.info.find((entry) => entry.title === 'Original Owner')?.value ?? '')
          fetchProfiles([data.user_id, ...(data.bot_id ? [String(data.bot_id)] : []), ...owners])
        })
        .catch((err: unknown) => {
          if (id !== generation.current) return
          setLookup({
            status: 'error',
            robloxId,
            message: err instanceof InventoryNotFoundError ? err.message : 'Failed to load inventory data. Try again.'
          })
          fetchProfiles([robloxId])
        })
      inventoryApi.networth(robloxId).then((rows) => id === generation.current && setNetworth(rows))
      inventoryApi.money(robloxId).then((rows) => id === generation.current && setMoney(rows))
      inventoryApi.discord(robloxId).then((row) => id === generation.current && setDiscord(row))
    },
    [setSavedId, fetchProfiles, remember]
  )

  const search = useCallback(
    (input: string) => {
      const query = input.trim()
      if (!query) return
      if (/^\d+$/.test(query)) {
        load(query)
        return
      }
      const id = ++generation.current
      setLookup({ status: 'loading' })
      dupesApi
        .resolveUsername(query)
        .then((found) => {
          if (id !== generation.current) return
          if (!found) {
            setLookup({ status: 'error', message: `Username "${query}" not found. Check the spelling and try again.` })
            return
          }
          setProfiles((prev) => ({ ...prev, [String(found.id)]: found }))
          load(String(found.id))
        })
        .catch((err: unknown) => {
          if (id !== generation.current) return
          setLookup({
            status: 'error',
            message:
              err instanceof DupeUserNotFoundError
                ? `Username "${query}" not found. Check the spelling and try again.`
                : 'Server error while looking up that username. Try searching by Roblox ID instead.'
          })
        })
    },
    [load]
  )

  const startedRef = useRef(false)
  useEffect(() => {
    if (startedRef.current) return
    const initial = savedId ?? ownRobloxId
    if (!initial) return
    startedRef.current = true
    load(initial)
  }, [savedId, ownRobloxId, load])

  const data = lookup.status === 'ready' ? lookup.data : null
  const currentId = data?.user_id ?? null
  const isOwn = !!currentId && currentId === ownRobloxId
  const reload = useCallback(() => {
    if (currentId) load(currentId, true)
  }, [currentId, load])

  const [scan, startScan] = useScan(currentId, isOwn, token, reload)

  const setFilters = useCallback((update: Partial<InventoryFilters>) => setFilterState((prev) => ({ ...prev, ...update })), [])
  const displayName = useCallback((id: string) => userDisplay(profiles[id], id), [profiles])

  useTabTitle(currentId ? `Inventory | ${profiles[currentId]?.name ?? currentId}` : undefined)

  const value: InventoryContextValue = {
    lookup,
    data,
    items,
    itemsById,
    networth,
    money,
    discord,
    profiles,
    ownRobloxId,
    isOwn,
    savedId,
    filters,
    setFilters,
    search,
    reload,
    fetchProfiles,
    displayName,
    scan,
    startScan,
    tab,
    setTab,
    recent,
    clearRecent
  }
  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>
}
