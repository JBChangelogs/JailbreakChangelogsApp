import { useEffect, useMemo, useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import { Checkbox } from '@renderer/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { ThemeIcon } from '@renderer/components/ui/theme-icon'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { RobloxAvatar } from '@renderer/components/dupefinder/RobloxAvatar'
import { UnlockBadges } from '@renderer/components/dupefinder/DupeItemCard'
import { useTabs } from '@renderer/contexts/TabsContext'
import { CategoryIconBadge } from '@renderer/lib/categoryIcons'
import { VerifiedIcon } from '@renderer/lib/dupeDisplay'
import {
  VALUE_SORT_GROUPS,
  demandOrder,
  formatFullValue,
  getDemandColor,
  getItemImagePath,
  getTrendColor,
  handleImageError,
  parseCashValue
} from '@renderer/lib/itemValueUtils'
import {
  cleanValue,
  copyKey,
  dupedValue,
  hasValue,
  infoValue,
  isSeasonal,
  type InventoryItem
} from '@renderer/lib/inventoryApi'
import { cn } from '@renderer/lib/utils'
import type { DupeFinderHistoryEntry } from '@shared/dupe'
import type { Item } from '@shared/item'
import { CategoryChip, FieldLabel, FieldSelect, Pager, type SelectGroup } from './InventoryParts'
import { MAX_VALUE_RANGE, useInventory, type InventoryFilters } from './InventoryContext'
import { filterLabelOf, networthIncludesMoney } from './InventoryProfile'

const WEBSITE = 'https://jailbreakchangelogs.com'
const open = (url: string): void => void window.api.openExternal(url)
const PAGE_SIZE = 16
const NOT_LOGGED = new Set([142, 467, 171, 640, 634, 152])

export const SORT_GROUPS: SelectGroup[] = [
  {
    label: 'Date',
    options: [
      { value: 'created-desc', label: 'Newest First' },
      { value: 'created-asc', label: 'Oldest First' }
    ]
  },
  ...VALUE_SORT_GROUPS.filter((group) => group.label !== 'Last Updated')
]

const rangeActive = ([min, max]: [number, number]): boolean => min > 0 || max < MAX_VALUE_RANGE
const latestTrade = (item: InventoryItem): number => (item.history?.length ? Math.max(...item.history.map((h) => h.TradeTime)) : 0)
const randomKeys = new Map<string, number>()
const randomKey = (id: string): number => {
  if (!randomKeys.has(id)) randomKeys.set(id, Math.random())
  return randomKeys.get(id)!
}

export function sortInventory(entries: InventoryItem[], sort: string, itemsById: Map<number, Item>): InventoryItem[] {
  const value = (item: InventoryItem, field: 'cash_value' | 'duped_value'): number => {
    const catalog = itemsById.get(item.item_id)
    return parseCashValue(catalog ? catalog[field] : (infoValue(item, field === 'cash_value' ? 'Cash Value' : 'Duped Value') ?? null))
  }
  const demandRank = (item: InventoryItem): number => {
    const catalog = itemsById.get(item.item_id)
    const demand = item.isDuped ? catalog?.duped_demand : catalog?.demand
    return (demandOrder as readonly string[]).indexOf(demand ?? '')
  }
  const sorted = [...entries]
  sorted.sort((a, b) => {
    switch (sort) {
      case 'created-desc':
        return latestTrade(b) - latestTrade(a)
      case 'created-asc':
        return latestTrade(a) - latestTrade(b)
      case 'cash-desc':
        return value(b, 'cash_value') - value(a, 'cash_value')
      case 'cash-asc':
        return value(a, 'cash_value') - value(b, 'cash_value')
      case 'duped-desc':
        return value(b, 'duped_value') - value(a, 'duped_value')
      case 'duped-asc':
        return value(a, 'duped_value') - value(b, 'duped_value')
      case 'alpha-asc':
        return a.title.localeCompare(b.title)
      case 'alpha-desc':
        return b.title.localeCompare(a.title)
      case 'random':
        return randomKey(a.id) - randomKey(b.id)
      case 'unique-circulation-desc':
        return (b.uniqueCirculation ?? 0) - (a.uniqueCirculation ?? 0)
      case 'unique-circulation-asc':
        return (a.uniqueCirculation ?? 0) - (b.uniqueCirculation ?? 0)
      case 'demand-desc':
        return demandRank(b) - demandRank(a)
      case 'demand-asc':
        return demandRank(a) - demandRank(b)
      default:
        return 0
    }
  })
  return sorted
}

export function useCopyNumbers(items: InventoryItem[]): { counts: Map<string, number>; orders: Map<string, number> } {
  return useMemo(() => {
    const groups = new Map<string, InventoryItem[]>()
    for (const item of items) {
      const key = copyKey(item)
      groups.set(key, [...(groups.get(key) ?? []), item])
    }
    const counts = new Map<string, number>()
    const orders = new Map<string, number>()
    groups.forEach((group, key) => {
      counts.set(key, group.length)
      if (group.length > 1) [...group].sort((a, b) => a.id.localeCompare(b.id)).forEach((item, index) => orders.set(item.id, index + 1))
    })
    return { counts, orders }
  }, [items])
}

export function TradeAvatar({ userId }: { userId: string }): React.JSX.Element {
  return <RobloxAvatar userId={userId} className="h-10 w-10 bg-quaternary-bg" />
}

export function OwnerLink({ userId, children }: { userId: string; children?: React.ReactNode }): React.JSX.Element {
  const { profiles } = useInventory()
  const profile = profiles[userId]
  return (
    <button
      type="button"
      onClick={() => open(`https://www.roblox.com/users/${userId}/profile`)}
      className="flex items-center gap-1 font-medium text-link transition-colors hover:text-link-hover"
    >
      {profile?.name || userId}
      {profile?.hasVerifiedBadge && <VerifiedIcon className="h-3.5 w-3.5 text-[#3897f0]" />}
      {children}
    </button>
  )
}

const formatTradeTime = (seconds: number): string =>
  new Date(seconds * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

function TradeRow({ from, to, number, highlight }: { from: DupeFinderHistoryEntry; to: DupeFinderHistoryEntry; number?: number; highlight?: boolean }): React.JSX.Element {
  return (
    <div className={cn('flex items-center gap-3 rounded-lg border p-3', highlight ? 'border-[#FFD700] bg-[#FFD700]/10' : 'border-border-card bg-tertiary-bg')}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <div className="flex items-center gap-2">
          <TradeAvatar userId={String(from.UserId)} />
          <OwnerLink userId={String(from.UserId)} />
        </div>
        <div className="flex items-center gap-1 px-1 text-secondary-text">
          <ThemeIcon icon="heroicons:arrow-right" className="h-4 w-4 shrink-0" />
          {number !== undefined && <span className="text-xs whitespace-nowrap">Trade #{number}</span>}
        </div>
        <div className="flex items-center gap-2">
          <TradeAvatar userId={String(to.UserId)} />
          <OwnerLink userId={String(to.UserId)} />
        </div>
      </div>
      <div className="shrink-0 text-right text-sm text-secondary-text">{formatTradeTime(to.TradeTime)}</div>
    </div>
  )
}

export function OwnershipHistoryDialog({ item, onClose }: { item: InventoryItem | null; onClose: () => void }): React.JSX.Element {
  const { fetchProfiles } = useInventory()
  const owners = useMemo(() => (Array.isArray(item?.history) ? item!.history : []), [item])
  const ownerIds = useMemo(() => [...new Set(owners.map((owner) => String(owner.UserId)))], [owners])
  useEffect(() => fetchProfiles(ownerIds), [ownerIds, fetchProfiles])
  const signers = Array.isArray(item?.Sign) ? (item!.Sign as unknown[]).filter(Boolean).map(String) : []

  const body = (): React.ReactNode => {
    if (owners.length === 0) return <p className="py-8 text-center text-secondary-text">This item has no ownership history.</p>
    if (owners.length === 1) return <p className="py-8 text-center text-secondary-text">This item has no trade history yet — it has never been traded.</p>
    if (owners.length < 49) {
      return (
        <div className="space-y-2">
          {owners.slice(0, -1).map((from, index) => (
            <TradeRow key={`${from.UserId}-${owners[index + 1].TradeTime}`} from={from} to={owners[index + 1]} number={index + 1} highlight={index === 0} />
          ))}
        </div>
      )
    }
    const first = owners[0]
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-3 rounded-lg border border-[#FFD700] bg-[#FFD700]/10 p-3">
          <TradeAvatar userId={String(first.UserId)} />
          <div className="min-w-0 flex-1">
            <OwnerLink userId={String(first.UserId)}>
              <span className="ml-1 text-xs font-normal text-secondary-text">Original owner</span>
            </OwnerLink>
          </div>
          <div className="shrink-0 text-right text-sm text-secondary-text">{formatTradeTime(first.TradeTime)}</div>
        </div>
        <div className="relative py-4">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t-2 border-dashed border-tertiary-text/60" />
          </div>
          <div className="relative flex justify-center">
            <span className="rounded-full border border-border-card bg-secondary-bg px-3 text-xs font-medium text-secondary-text">
              Earlier trades may be missing — history capped at 49
            </span>
          </div>
        </div>
        {owners.slice(1, -1).map((from, index) => (
          <TradeRow key={`${from.UserId}-${owners[index + 2].TradeTime}`} from={from} to={owners[index + 2]} />
        ))}
      </div>
    )
  }

  return (
    <Dialog open={!!item} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-4xl">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle>{item.title}&apos;s Ownership History</DialogTitle>
              <div className="mt-2">
                <CategoryChip type={item.categoryTitle} />
              </div>
              {signers.length > 0 && (
                <p className="mt-2 text-sm text-secondary-text">
                  Autographed by <span className="font-medium text-primary-text">{signers.join(', ')}</span>
                </p>
              )}
              {ownerIds.length > 0 && <p className="mt-1 text-sm text-secondary-text">History of {ownerIds.length} owners</p>}
            </DialogHeader>
            <div className="min-h-0 overflow-y-auto px-5 pt-2 pb-5">{body()}</div>
            <div className="flex shrink-0 justify-end border-t border-border-primary p-4">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function MarketSummary({ data, isDuped }: { data?: Item; isDuped: boolean }): React.JSX.Element {
  const demand = isDuped ? data?.duped_demand : data?.demand
  return (
    <dl className="mb-3 grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border border-border-card bg-secondary-bg p-2.5">
      {[
        { label: 'Clean value', value: data?.cash_value },
        { label: 'Duped value', value: data?.duped_value }
      ].map(({ label, value }) => (
        <div key={label}>
          <dt className="mb-1 text-xs text-secondary-text">{label}</dt>
          <dd className="inline-flex rounded-md bg-button-info px-2 py-1 text-xs font-bold text-form-button-text">{formatFullValue(value ?? null)}</dd>
        </div>
      ))}
      <div>
        <dt className="mb-1 text-xs text-secondary-text">{isDuped ? 'Duped demand' : 'Demand'}</dt>
        <dd className={cn(getDemandColor(demand), 'inline-flex rounded-md px-2 py-1 text-xs font-bold')}>
          {hasValue(demand) ? demand : isDuped ? 'N/A' : 'Unknown'}
        </dd>
      </div>
      <div>
        <dt className="mb-1 text-xs text-secondary-text">Trend</dt>
        <dd className={cn(getTrendColor(data?.trend), 'inline-flex rounded-md px-2 py-1 text-xs font-bold')}>{hasValue(data?.trend) ? data!.trend : 'Unknown'}</dd>
      </div>
    </dl>
  )
}

export function InventoryItemCard({
  item,
  copyNumber,
  onHistory,
  actions
}: {
  item: InventoryItem
  copyNumber?: number
  onHistory: (item: InventoryItem) => void
  actions?: React.ReactNode
}): React.JSX.Element {
  const { data, itemsById, profiles, search } = useInventory()
  const itemData = itemsById.get(item.item_id)
  const missing = !!item.isMissing
  const ownerId = item.isOriginalOwner ? data!.user_id : infoValue(item, 'Original Owner')
  const owner = ownerId ? profiles[ownerId] : undefined
  const createdAt = infoValue(item, 'Created At')
  const limited = itemData?.is_limited === 1
  const seasonal = isSeasonal(itemData)
  const level = itemData?.level != null && itemData.level !== '' ? String(itemData.level) : null
  const dupeTree = (): void => {
    const params = new URLSearchParams({ id: item.id, title: item.title, itemId: String(item.item_id), category: item.categoryTitle })
    const original = infoValue(item, 'Original Owner')
    if (original) params.set('originalOwner', original)
    params.set('view', 'copy-tree')
    open(`${WEBSITE}/dupes/compare?${params}`)
  }

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-lg border p-3 text-primary-text transition-all duration-200',
        item.isOriginalOwner ? 'border-[#FFD700] bg-[#FFD700]/10' : 'border-border-card bg-tertiary-bg'
      )}
    >
      {copyNumber !== undefined && (
        <div className="absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-button-info text-xs font-bold text-form-button-text">
          #{copyNumber}
        </div>
      )}
      <div className={cn('mb-4 text-left', copyNumber !== undefined && 'pr-10')}>
        <h2 className="mb-1 font-bangers text-2xl tracking-wide wrap-break-word text-primary-text">{item.title}</h2>
        <CategoryChip type={item.categoryTitle} />
      </div>
      <div className="relative mb-3 aspect-video w-full overflow-hidden rounded-lg bg-secondary-bg">
        {(limited || seasonal) && (
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="absolute top-2 right-2 z-10">
                <CategoryIconBadge type={item.categoryTitle} isLimited={limited} isSeasonal={seasonal} className="h-4 w-4" />
              </div>
            </TooltipTrigger>
            <TooltipContent>{seasonal ? 'Seasonal item' : 'Limited item'}</TooltipContent>
          </Tooltip>
        )}
        <UnlockBadges season={itemData?.season ?? null} level={level} />
        <img
          src={getItemImagePath(item.categoryTitle, item.title)}
          alt={item.title}
          onError={handleImageError}
          className="h-full w-full object-cover"
          draggable={false}
        />
      </div>
      <MarketSummary data={itemData} isDuped={!!item.isDuped} />
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {ownerId && !missing && <RobloxAvatar userId={ownerId} label={owner?.name} className="h-8 w-8 border border-border-card bg-quaternary-bg" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-secondary-text">Original owner</p>
            {missing ? (
              <p>???</p>
            ) : ownerId ? (
              <button
                type="button"
                onClick={() => open(`https://www.roblox.com/users/${ownerId}/profile`)}
                className="flex max-w-full items-center gap-1 text-sm font-medium text-link hover:text-link-hover hover:underline"
              >
                <span className="truncate">{owner?.name || owner?.displayName || ownerId}</span>
                {owner?.hasVerifiedBadge && <VerifiedIcon className="h-3.5 w-3.5 shrink-0 text-[#3897f0]" />}
              </button>
            ) : (
              <p className="text-sm text-secondary-text">Unknown</p>
            )}
            {ownerId && !missing && !item.isOriginalOwner && (
              <button type="button" onClick={() => search(ownerId)} className="text-xs text-link hover:text-link-hover hover:underline">
                Check inventory
              </button>
            )}
          </div>
          {item.isDuped && (
            <button
              type="button"
              onClick={dupeTree}
              aria-label="May be duped, view dupe tree"
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-status-warning/50 bg-status-warning/30 px-1.5 py-1 text-xs font-medium text-primary-text hover:bg-status-warning/40"
            >
              <ThemeIcon icon="heroicons:exclamation-triangle" className="h-3.5 w-3.5" />
              Dupe tree
              <ThemeIcon icon="heroicons:arrow-top-right-on-square" className="h-3 w-3" />
            </button>
          )}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3">
          <p className="min-w-0 text-sm text-secondary-text">{!createdAt && actions ? null : `Created ${missing ? '???' : createdAt || 'date unknown'}`}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => onHistory(item)}>
              History
            </Button>
            {actions}
          </div>
        </div>
      </div>
    </div>
  )
}

function ValueRangeFilter({ value, onCommit }: { value: [number, number]; onCommit: (range: [number, number]) => void }): React.JSX.Element {
  const [local, setLocal] = useState(value)
  const [minInput, setMinInput] = useState(value[0].toLocaleString('en-US'))
  const [maxInput, setMaxInput] = useState(value[1].toLocaleString('en-US'))
  useEffect(() => {
    setLocal(value)
  }, [value])
  useEffect(() => {
    setMinInput(local[0].toLocaleString('en-US'))
    setMaxInput(local[1].toLocaleString('en-US'))
  }, [local])
  const snap = (raw: number): number => {
    const points = [0, 10_000_000, 25_000_000, MAX_VALUE_RANGE]
    const nearest = points.reduce((best, point) => (Math.abs(point - raw) < Math.abs(best - raw) ? point : best), points[0])
    return Math.abs(nearest - raw) <= 500_000 ? nearest : raw
  }
  const strip = (text: string): string => text.replace(/,/g, '')
  const thumb =
    'pointer-events-none absolute inset-x-0 top-1/2 h-1.5 w-full -translate-y-1/2 appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-button-info [&::-webkit-slider-thumb]:bg-primary-bg'
  const commitInput = (index: 0 | 1, text: string): void => {
    let next = parseInt(strip(text)) || 0
    next = index === 0 ? Math.max(0, Math.min(next, local[1])) : Math.max(local[0], Math.min(next, MAX_VALUE_RANGE))
    const range: [number, number] = index === 0 ? [next, local[1]] : [local[0], next]
    setLocal(range)
    onCommit(range)
  }
  const field = 'h-7 w-24 rounded border border-border-card bg-tertiary-bg px-2 text-[11px] text-primary-text focus:border-button-info focus:outline-none'
  return (
    <div className="w-full rounded-lg border border-border-card bg-secondary-bg px-3 py-2">
      <div className="flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between">
        <span className="text-xs text-secondary-text">Value Range</span>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              inputMode="numeric"
              aria-label="Minimum value"
              placeholder="Min"
              value={minInput}
              onFocus={(e) => setMinInput(strip(e.target.value))}
              onChange={(e) => setMinInput(e.target.value.replace(/\D/g, ''))}
              onBlur={() => commitInput(0, minInput)}
              className={field}
            />
            <span className="text-xs text-secondary-text">-</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Maximum value"
              placeholder="Max"
              value={maxInput}
              onFocus={(e) => setMaxInput(strip(e.target.value))}
              onChange={(e) => setMaxInput(e.target.value.replace(/\D/g, ''))}
              onBlur={() => commitInput(1, maxInput)}
              className={field}
            />
          </div>
          <span className="text-[11px] whitespace-nowrap text-secondary-text">
            {local[0].toLocaleString('en-US')} - {local[1] >= MAX_VALUE_RANGE ? `${MAX_VALUE_RANGE.toLocaleString('en-US')}+` : local[1].toLocaleString('en-US')}
          </span>
        </div>
      </div>
      <div className="relative mt-3 h-5">
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-tertiary-bg" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-button-info"
          style={{ left: `${(local[0] / MAX_VALUE_RANGE) * 100}%`, right: `${100 - (local[1] / MAX_VALUE_RANGE) * 100}%` }}
        />
        {([0, 1] as const).map((index) => (
          <input
            key={index}
            type="range"
            min={0}
            max={MAX_VALUE_RANGE}
            step={50_000}
            value={local[index]}
            aria-label={index === 0 ? 'Minimum value slider' : 'Maximum value slider'}
            onChange={(e) => {
              const next = snap(Number(e.target.value))
              setLocal(index === 0 ? [Math.min(next, local[1]), local[1]] : [local[0], Math.max(next, local[0])])
            }}
            onPointerUp={() => onCommit(local)}
            onKeyUp={() => onCommit(local)}
            className={thumb}
          />
        ))}
      </div>
      <div className="relative mt-1 h-4 w-full text-[10px] text-secondary-text">
        {[
          { value: 10_000_000, label: '10M' },
          { value: 25_000_000, label: '25M' },
          { value: 50_000_000, label: '50M' }
        ].map((mark) => (
          <span key={mark.value} className="absolute -translate-x-1/2" style={{ left: `${(mark.value / MAX_VALUE_RANGE) * 100}%` }}>
            {mark.label}
          </span>
        ))}
      </div>
    </div>
  )
}

function ToggleButton({ active, onClick, icon, iconStyle, disabled, children }: { active: boolean; onClick: () => void; icon: string; iconStyle?: React.CSSProperties; disabled?: boolean; children: React.ReactNode }): React.JSX.Element {
  return (
    <Button size="sm" variant={active ? 'default' : 'secondary'} aria-pressed={active} disabled={disabled} onClick={onClick} className="w-fit">
      <span style={iconStyle} className="inline-flex">
        <ThemeIcon icon={icon} className="h-4 w-4" />
      </span>
      {children}
    </Button>
  )
}

function Radio({ checked, disabled, onChange, children }: { checked: boolean; disabled?: boolean; onChange: () => void; children: React.ReactNode }): React.JSX.Element {
  return (
    <label className={cn('flex items-center gap-2', disabled ? 'opacity-50' : 'cursor-pointer')}>
      <input type="radio" checked={checked} disabled={disabled} onChange={onChange} className="h-4 w-4 cursor-pointer accent-[var(--color-button-info)]" />
      <span className="text-sm text-primary-text">{children}</span>
    </label>
  )
}

function Filters({ categories }: { categories: string[] }): React.JSX.Element {
  const { filters: f, setFilters } = useInventory()
  const toggle = (update: Partial<InventoryFilters>): void => setFilters(update)
  return (
    <div className="mb-4 flex flex-col gap-4">
      <div className="grid w-full grid-cols-2 gap-4 @2xl:flex">
        <div className="col-span-2 w-full @2xl:w-1/3">
          <FieldLabel>Search items</FieldLabel>
          <div className="relative">
            <ThemeIcon icon="heroicons:magnifying-glass" className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-secondary-text" />
            <input
              type="text"
              value={f.search}
              maxLength={50}
              placeholder="Search items..."
              onChange={(e) => setFilters({ search: e.target.value })}
              className="h-12 w-full rounded-lg border border-border-card bg-tertiary-bg px-10 text-sm text-primary-text placeholder-secondary-text transition-colors focus:border-button-info focus:outline-none"
            />
            {f.search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilters({ search: '' })}
                className="absolute top-1/2 right-3 h-5 w-5 -translate-y-1/2 text-secondary-text hover:text-primary-text"
              >
                <ThemeIcon icon="heroicons:x-mark" className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
        <div className="min-w-0 @2xl:w-1/3">
          <FieldLabel>Category</FieldLabel>
          <FieldSelect
            label="Filter by category"
            value={f.category || 'all'}
            groups={[{ options: [{ value: 'all', label: 'All categories' }, ...categories.map((c) => ({ value: c, label: c }))] }]}
            onChange={(value) => setFilters({ category: value === 'all' ? '' : value })}
            className="h-12 bg-tertiary-bg"
          />
        </div>
        <div className="min-w-0 @2xl:w-1/3">
          <FieldLabel>Sort by</FieldLabel>
          <FieldSelect label="Sort items" value={f.sort} groups={SORT_GROUPS} onChange={(value) => setFilters({ sort: value })} className="h-12 bg-tertiary-bg" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={f.advanced ? 'default' : 'secondary'} onClick={() => toggle({ advanced: !f.advanced })} className="w-fit">
          <ThemeIcon icon="rivet-icons:filter" className="h-4 w-4" />
          Filter
          <ThemeIcon icon={f.advanced ? 'heroicons:chevron-up' : 'heroicons:chevron-down'} className="h-4 w-4" />
        </Button>
        <ToggleButton
          active={f.original}
          icon="heroicons:shield-check"
          onClick={() => toggle(f.original ? { original: false } : { original: true, nonOriginal: false, missing: false })}
        >
          OG Only
        </ToggleButton>
        <ToggleButton
          active={f.nonOriginal}
          icon="heroicons:shield-exclamation"
          onClick={() => toggle(f.nonOriginal ? { nonOriginal: false } : { nonOriginal: true, original: false, missing: false })}
        >
          Non-OG Only
        </ToggleButton>
        <ToggleButton active={f.signed} icon="heroicons:pencil-square" onClick={() => toggle(f.signed ? { signed: false } : { signed: true, missing: false })}>
          Autographed Only
        </ToggleButton>
        <ToggleButton
          active={f.limited}
          disabled={f.missing}
          icon="mdi:clock"
          iconStyle={{ color: '#ffd700' }}
          onClick={() => toggle(f.limited ? { limited: false } : { limited: true, excludeObtainables: false })}
        >
          Limiteds Only
        </ToggleButton>
        <ToggleButton
          active={f.seasonal}
          disabled={f.missing}
          icon="noto-v1:snowflake"
          onClick={() => toggle(f.seasonal ? { seasonal: false } : { seasonal: true, excludeObtainables: false })}
        >
          Seasonal Only
        </ToggleButton>
        <ToggleButton
          active={f.excludeObtainables}
          disabled={f.missing}
          icon="rivet-icons:filter"
          onClick={() => toggle(f.excludeObtainables ? { excludeObtainables: false } : { excludeObtainables: true, limited: false, seasonal: false })}
        >
          Exclude Obtainables
        </ToggleButton>
      </div>
      {f.advanced && (
        <div className="rounded-lg border border-border-card bg-tertiary-bg p-4">
          <div className="flex flex-col gap-4 @4xl:flex-row @4xl:items-center @4xl:gap-8">
            <div className="flex shrink-0 flex-col gap-4">
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-primary-text">Tradability:</span>
                <div className="flex flex-wrap gap-4">
                  <Radio checked={!f.tradable && !f.untradable} disabled={f.missing} onChange={() => toggle({ tradable: false, untradable: false })}>
                    All
                  </Radio>
                  <Radio checked={f.tradable} disabled={f.missing} onChange={() => toggle({ tradable: true, untradable: false })}>
                    Tradable Only
                  </Radio>
                  <Radio checked={f.untradable} disabled={f.missing} onChange={() => toggle({ untradable: true, tradable: false })}>
                    Untradable Only
                  </Radio>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-primary-text">Other:</span>
                <div className="flex flex-wrap gap-4">
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={f.hideDuplicates}
                      onCheckedChange={(checked) =>
                        toggle(
                          checked === true
                            ? { hideDuplicates: true, missing: false }
                            : {
                                hideDuplicates: false,
                                excludeObtainables: false,
                                limited: false,
                                seasonal: false,
                                tradable: false,
                                untradable: false,
                                ...(f.sort.startsWith('cash-') || f.sort.startsWith('duped-') ? { sort: 'alpha-asc' } : {})
                              }
                        )
                      }
                    />
                    <span className="text-sm text-primary-text">Hide Duplicates</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={f.missing}
                      onCheckedChange={(checked) =>
                        toggle(
                          checked === true
                            ? {
                                missing: true,
                                range: [0, MAX_VALUE_RANGE],
                                excludeObtainables: false,
                                original: false,
                                nonOriginal: false,
                                signed: false,
                                hideDuplicates: false
                              }
                            : { missing: false }
                        )
                      }
                    />
                    <span className="text-sm text-primary-text">Show Missing Items</span>
                  </label>
                </div>
              </div>
            </div>
            {!f.missing && (
              <div className="min-w-0 flex-1">
                <ValueRangeFilter value={f.range} onCommit={(range) => setFilters({ range })} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function InventoryItems(): React.JSX.Element {
  const { data, items: catalog, itemsById, filters: f } = useInventory()
  const { open: openTab } = useTabs()
  const [page, setPage] = useState(1)
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null)
  const inventory = data!
  const all = useMemo(() => [...inventory.data, ...inventory.duplicates], [inventory])
  const { counts, orders } = useCopyNumbers(all)

  const filtered = useMemo(() => {
    const query = f.search.trim().toLowerCase()
    const matches = (name: string, type: string): boolean => !query || name.toLowerCase().includes(query) || type.toLowerCase().includes(query)
    if (f.missing) {
      const owned = new Set(all.flatMap((item) => [item.item_id, item.parent_id ?? item.item_id]))
      const missing = catalog
        .filter((item) => !owned.has(item.id) && !NOT_LOGGED.has(item.id) && matches(item.name, item.type) && (!f.category || f.category === item.type))
        .map(
          (item): InventoryItem => ({
            id: `missing-${item.id}`,
            item_id: item.id,
            title: item.name,
            categoryTitle: item.type,
            info: [
              { title: 'Cash Value', value: 'N/A' },
              { title: 'Duped Value', value: 'N/A' },
              { title: 'Original Owner', value: '???' },
              { title: 'Created At', value: '???' }
            ],
            isOriginalOwner: false,
            history: [],
            timesTraded: 0,
            uniqueCirculation: 0,
            season: null,
            level: null,
            isMissing: true
          })
        )
      return f.sort.startsWith('created-') ? missing.sort((a, b) => a.title.localeCompare(b.title)) : sortInventory(missing, f.sort, itemsById)
    }
    const list = all.filter((item) => {
      const meta = itemsById.get(item.item_id)
      if (!matches(item.title, item.categoryTitle)) return false
      if (f.category && item.categoryTitle !== f.category) return false
      if (f.original && !item.isOriginalOwner) return false
      if (!f.original && f.nonOriginal && item.isOriginalOwner) return false
      if (f.signed && !(Array.isArray(item.Sign) && item.Sign.some(Boolean))) return false
      if (f.limited && meta?.is_limited !== 1) return false
      if (f.seasonal && !isSeasonal(meta)) return false
      if (f.excludeObtainables && meta?.is_limited !== 1 && !isSeasonal(meta)) return false
      if (f.tradable && meta?.tradable !== 1) return false
      if (!f.tradable && f.untradable && meta?.tradable !== 0) return false
      if (rangeActive(f.range)) {
        const value = item.isDuped ? dupedValue(item, meta) : cleanValue(item, meta)
        if (value < f.range[0] || (f.range[1] < MAX_VALUE_RANGE && value > f.range[1])) return false
      }
      return true
    })
    const seen = new Set<string>()
    const deduped = f.hideDuplicates
      ? list.filter((item) => {
          const key = copyKey(item)
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
      : list
    return sortInventory(deduped, f.sort, itemsById)
  }, [all, catalog, itemsById, f])

  useEffect(() => setPage(1), [f])

  const categories = useMemo(
    () => [...new Set((f.missing ? catalog.map((item) => item.type) : all.map((item) => item.categoryTitle)).filter(Boolean))].sort(),
    [f.missing, catalog, all]
  )

  const filterLabel = filterLabelOf(f)
  const prefix = filterLabel ? `${filterLabel} ` : ''
  const listed = useMemo(() => {
    let clean = 0
    let duped = 0
    for (const item of filtered) {
      const meta = itemsById.get(item.item_id)
      if (item.isDuped) duped += dupedValue(item, meta)
      else clean += cleanValue(item, meta)
    }
    return { clean, duped }
  }, [filtered, itemsById])
  const listedNetworth = listed.clean + listed.duped + (networthIncludesMoney(f) ? Number(inventory.money) || 0 : 0)
  const filtering =
    !!f.search ||
    f.original ||
    f.nonOriginal ||
    f.signed ||
    f.hideDuplicates ||
    f.missing ||
    f.limited ||
    f.seasonal ||
    f.excludeObtainables ||
    f.tradable ||
    f.untradable ||
    rangeActive(f.range) ||
    !!f.category
  const rangeText = rangeActive(f.range)
    ? f.range[1] >= MAX_VALUE_RANGE
      ? `$${f.range[0].toLocaleString('en-US')}+`
      : `$${f.range[0].toLocaleString('en-US')} - $${f.range[1].toLocaleString('en-US')}`
    : ''
  const counter = filtering
    ? `Found ${filtered.length} ${filtered.length === 1 ? 'item' : 'items'}${f.search ? ` matching "${f.search}"` : ''}${
        f.original ? ' (Original only)' : f.nonOriginal ? ' (Non-original only)' : ''
      }${f.hideDuplicates ? ' (Duplicates hidden)' : ''}${f.missing ? ' (Missing items)' : ''}${f.signed ? ' (Autographed only)' : ''}${
        f.limited ? ' (Limited only)' : ''
      }${f.seasonal ? ' (Seasonal only)' : ''}${f.excludeObtainables ? ' (Limited or Seasonal only)' : ''}${f.tradable ? ' (Tradable only)' : ''}${
        f.untradable ? ' (Untradable only)' : ''
      }${rangeText ? ` (Value ${rangeText})` : ''}${f.category ? ` in ${f.category}` : ''}`
    : `Total Items: ${filtered.length}`

  const pages = Math.ceil(filtered.length / PAGE_SIZE)
  const current = Math.min(page, Math.max(1, pages))
  const shown = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div>
      <Filters categories={categories} />
      <div className="mb-4">
        <p className="text-secondary-text">{counter}</p>
        {!f.missing && (
          <p className="mt-1 text-sm text-primary-text">
            {prefix}Clean Inventory Value: ${listed.clean.toLocaleString('en-US')}
            {` · ${filterLabel ? `${filterLabel} Networth` : 'Total Networth'}: $${listedNetworth.toLocaleString('en-US')}`}
            {inventory.duplicates.length ? ` · ${prefix}Duped Value: $${listed.duped.toLocaleString('en-US')}` : ''}
          </p>
        )}
      </div>
      {filtered.length > 0 && (
        <div className="mb-4 rounded-lg border border-button-info bg-button-info/10 p-3">
          <div className="flex items-start gap-2 text-sm text-primary-text">
            <ThemeIcon icon="heroicons:light-bulb" className="h-5 w-5 shrink-0 text-button-info" />
            <span className="font-medium">
              To check if an item is duped, please use our{' '}
              <button type="button" className="font-bold underline" onClick={() => openTab('dupefinder', { newTab: true })}>
                Dupe Finder
              </button>
              .
            </span>
          </div>
        </div>
      )}
      {filtered.length === 0 ? (
        <p className="py-8 text-center text-secondary-text">No items found matching your criteria.</p>
      ) : (
        <>
          {pages > 1 && (
            <div className="mb-4">
              <Pager page={current} count={pages} onChange={setPage} />
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2 @6xl:grid-cols-3 @7xl:grid-cols-4">
            {shown.map((item) => (
              <InventoryItemCard
                key={item.id}
                item={item}
                copyNumber={!f.hideDuplicates && (counts.get(copyKey(item)) ?? 1) > 1 ? orders.get(item.id) : undefined}
                onHistory={setHistoryItem}
              />
            ))}
          </div>
          <Pager page={current} count={pages} onChange={setPage} />
        </>
      )}
      <OwnershipHistoryDialog item={historyItem} onClose={() => setHistoryItem(null)} />
    </div>
  )
}
