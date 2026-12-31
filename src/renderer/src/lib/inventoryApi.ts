import type { DupeFinderHistoryEntry, DupeFinderInfo } from '@shared/dupe'
import type { Item } from '@shared/item'
import { parseCashValue } from '@renderer/lib/itemValueUtils'

const DATA_API = 'https://data.jailbreakchangelogs.com'
const MAIN_API = 'https://api.jailbreakchangelogs.com'

export interface InventoryItem {
  id: string
  item_id: number
  title: string
  categoryTitle: string
  info: DupeFinderInfo[]
  isOriginalOwner: boolean
  history: DupeFinderHistoryEntry[]
  timesTraded: number
  uniqueCirculation: number
  season: number | null
  level: number | null
  Sign?: unknown
  parent_id?: number | null
  edition?: string | null
  isDuped?: boolean
  isMissing?: boolean
}

export interface InventoryData {
  user_id: string
  trade_note?: { note?: string | null } | null
  data: InventoryItem[]
  duplicates: InventoryItem[]
  item_count: number
  dupe_count: number
  level: number | null
  money: number | null
  xp: number | null
  gamepasses: string[]
  scan_count: number
  bot_id: string | null
  created_at: number
  updated_at: number
}

export interface NetworthSnapshot {
  snapshot_time: number
  networth: number
  inventory_count: number
  money?: number
  inventory_value?: number
  duplicates_count?: number
  duplicates_value?: number | null
  percentages?: Record<string, number>
  duplicates_percentages?: Record<string, number> | null
}

export interface MoneySnapshot {
  money: number
  updated_at: number
}

export interface HistoricalInventoryItem {
  item_id: string
  branch_id: string
  catalog_item_id: number
  title: string
  category_title: string
  held_since: number
  original_owner: string | null
  is_original_owner: boolean
  is_duplicated: boolean
  history: { from_user_id: string | null; to_user_id: string; trade_time: number; gap: boolean }[]
}

export interface InventoryHistoryData {
  as_of: number
  items: HistoricalInventoryItem[]
}

export interface ItemOwnerData {
  duplicated_since: boolean
  owners: { user_id: string; last_seen: number | null; still_held: boolean | null; left_at: number | null }[]
}

export const INVENTORY_HISTORY_START = '2026-10-31'

async function getOrNull<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { cache: 'no-store' })
  if (res.status === 404) return null
  if (res.status === 400) throw new Error('Invalid date.')
  if (!res.ok) throw new Error('Unable to load data. Please try again.')
  return res.json()
}

export interface ScanEntry {
  scan_id: string
  created_at: number
}

export interface DiscordConnection {
  id: string
  username: string
  global_name: string | null
}

export class InventoryNotFoundError extends Error {}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? value : [])

async function getJson<T>(url: string, fallback: T): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' }).catch(() => null)
  if (!res?.ok) return fallback
  return ((await res.json().catch(() => null)) as T | null) ?? fallback
}

export const inventoryApi = {
  get: async (robloxId: string): Promise<InventoryData> => {
    const res = await fetch(`${DATA_API}/v2/users/${encodeURIComponent(robloxId)}`, { cache: 'no-store' })
    if (res.status === 404) throw new InventoryNotFoundError('This user has not been scanned by our bots yet.')
    if (!res.ok) throw new Error('Failed to fetch inventory data')
    const data = await res.json()
    return {
      ...data,
      user_id: String(data?.user_id ?? robloxId),
      data: list<InventoryItem>(data?.data),
      duplicates: list<InventoryItem>(data?.duplicates).map((item) => ({ ...item, isDuped: true })),
      gamepasses: list<string>(data?.gamepasses),
      item_count: Number(data?.item_count) || 0,
      dupe_count: Number(data?.dupe_count) || 0,
      scan_count: Number(data?.scan_count) || 0
    }
  },
  networth: (robloxId: string): Promise<NetworthSnapshot[]> =>
    getJson(`${DATA_API}/v2/users/${encodeURIComponent(robloxId)}/networth/history`, [] as NetworthSnapshot[]).then(list<NetworthSnapshot>),
  money: (robloxId: string): Promise<MoneySnapshot[]> =>
    getJson(`${DATA_API}/v2/users/${encodeURIComponent(robloxId)}/money/history`, [] as MoneySnapshot[]).then(list<MoneySnapshot>),
  scans: (robloxId: string, limit = 1000): Promise<ScanEntry[]> =>
    getJson(`${DATA_API}/v2/users/${encodeURIComponent(robloxId)}/scans?limit=${limit}`, [] as ScanEntry[]).then(list<ScanEntry>),
  history: (robloxId: string, date: string): Promise<InventoryHistoryData | null> =>
    getOrNull(`${DATA_API}/v2/users/${encodeURIComponent(robloxId)}/inventory/history?date=${date}`),
  owner: (itemId: string, branchId: string): Promise<ItemOwnerData | null> =>
    getOrNull(`${DATA_API}/v2/item-instances/${encodeURIComponent(itemId)}/owner?branch_id=${encodeURIComponent(branchId)}`),
  queuePosition: async (robloxId: string): Promise<{ position: number; delay: number } | null> => {
    const res = await fetch(`${DATA_API}/queue/position/${encodeURIComponent(robloxId)}`, { cache: 'no-store' })
    if (res.status === 404) return null
    if (!res.ok) throw new Error('Failed to fetch queue position')
    const data = await res.json().catch(() => null)
    return typeof data?.position === 'number' ? { position: data.position, delay: Number(data.delay) || 0 } : null
  },
  discord: (robloxId: string): Promise<DiscordConnection | null> =>
    getJson<DiscordConnection | null>(`${MAIN_API}/v2/users/by-roblox-id/${encodeURIComponent(robloxId)}`, null).then((user) =>
      user?.id ? user : null
    ),
  scanUrl: (token: string): string => `${DATA_API}/v2/me/scan?token=${encodeURIComponent(token)}`
}

export const GAMEPASS_ORDER = ['VIP', 'PremiumGarage', 'BOSS', 'SWAT', 'TradingVIP', 'DuffelBag', 'Stereo', 'Walmart', 'Stash']

export const GAMEPASSES: Record<string, { name: string; id: number; slug: string }> = {
  PremiumGarage: { name: 'Pro Garage', id: 2725211, slug: 'Pro-Garage' },
  DuffelBag: { name: 'Bigger Duffel Bag', id: 2219040, slug: 'Duffel-Bag' },
  SWAT: { name: 'SWAT', id: 2070427, slug: 'SWAT-Team' },
  Stereo: { name: 'Car Stereo', id: 2218187, slug: 'Car-Stereo' },
  BOSS: { name: 'Crime BOSS', id: 4974038, slug: 'Crime-Boss' },
  VIP: { name: 'Very Important Player [VIP]', id: 2296901, slug: 'Very-Important-Player-VIP' },
  TradingVIP: { name: 'VIP Trading', id: 56149618, slug: 'VIP-Trading' },
  Walmart: { name: 'Walmart', id: 1142100573, slug: 'The-Pass' },
  Stash: { name: 'Extra Storage', id: 2068240, slug: 'Extra-Storage-Retiring-Soon' }
}

export const gamepassImage = (key: string): string =>
  `https://assets.jailbreakchangelogs.com/assets/images/gamepasses/${key}.webp`

export const infoValue = (item: InventoryItem, title: string): string | undefined =>
  item.info.find((entry) => entry.title === title)?.value

export const hasValue = (value?: string | null): value is string => !!value && value.trim() !== '' && value !== 'N/A' && value !== 'null'

export const toAmount = (value?: string | null): number => Math.max(0, parseCashValue(value ?? null))

export const cleanValue = (item: InventoryItem, catalog?: Item): number => toAmount(infoValue(item, 'Cash Value') ?? catalog?.cash_value)

export const dupedValue = (item: InventoryItem, catalog?: Item): number => {
  const duped = infoValue(item, 'Duped Value') ?? catalog?.duped_value
  return toAmount(hasValue(duped) ? duped : (infoValue(item, 'Cash Value') ?? catalog?.cash_value))
}

export const isSeasonal = (item?: Item): boolean => item?.is_seasonal === 1

export const copyKey = (item: InventoryItem): string => JSON.stringify([item.categoryTitle, item.title, item.item_id])

export const formatCount = (value: number): string => new Intl.NumberFormat('en-US').format(value)

export const formatPercentage = (value: number): string => (Math.floor(value * 100) / 100).toFixed(2)

export const formatCompact = (value: number): string => {
  const abs = Math.abs(value)
  const scaled = (divisor: number, suffix: string): string => `${Number((value / divisor).toFixed(2))}${suffix}`
  if (abs >= 1e12) return scaled(1e12, 'T')
  if (abs >= 1e9) return scaled(1e9, 'B')
  if (abs >= 1e6) return scaled(1e6, 'M')
  if (abs >= 1e3) return scaled(1e3, 'K')
  return value.toString()
}

export function formatScanQueueWait(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds))
  const minutes = Math.floor(total / 60)
  return minutes > 0 ? `${minutes}m ${total % 60}s` : `${total}s`
}

export function relativeTime(seconds: number): string {
  const diff = Date.now() / 1000 - seconds
  const units: [number, string][] = [
    [31536000, 'year'],
    [2592000, 'month'],
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute']
  ]
  for (const [size, unit] of units) {
    const n = Math.floor(diff / size)
    if (n >= 1) return `${n} ${unit}${n === 1 ? '' : 's'} ago`
  }
  return 'just now'
}

export const toSeconds = (value: number): number => (value > 1e12 ? Math.floor(value / 1000) : value)

export function formatDate(seconds: number): string {
  return new Date(toSeconds(seconds) * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}
