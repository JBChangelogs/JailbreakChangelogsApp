import { useEffect, useMemo, useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { EmptyState } from '@renderer/components/ui/empty-state'
import {
  INVENTORY_HISTORY_START,
  inventoryApi,
  type HistoricalInventoryItem,
  type InventoryHistoryData,
  type InventoryItem,
  type ItemOwnerData
} from '@renderer/lib/inventoryApi'
import { useInventory } from './InventoryContext'
import { FieldSelect, Pager, SearchField } from './InventoryParts'
import { InventoryItemCard, OwnerLink, OwnershipHistoryDialog, TradeAvatar } from './InventoryItems'

const PAGE_SIZE = 16
const SORTS = [
  { label: 'Date held', options: [{ value: 'created-desc', label: 'Newest First' }, { value: 'created-asc', label: 'Oldest First' }] },
  { label: 'Name', options: [{ value: 'alpha-asc', label: 'Name: A-Z' }, { value: 'alpha-desc', label: 'Name: Z-A' }] }
]

const utcDay = (seconds: number): string => new Date(seconds * 1000).toISOString().slice(0, 10)
const formatUtc = (seconds: number): string => new Date(seconds * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC')
const formatDay = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

const toInventoryItem = (item: HistoricalInventoryItem): InventoryItem => {
  const trades = Array.isArray(item.history) ? item.history : []
  const first = trades[0]
  const owners = [
    ...(first?.from_user_id ? [{ UserId: Number(first.from_user_id), TradeTime: first.trade_time }] : []),
    ...trades.map((trade) => ({ UserId: Number(trade.to_user_id), TradeTime: trade.trade_time }))
  ]
  return {
    id: item.item_id,
    item_id: item.catalog_item_id,
    title: item.title,
    categoryTitle: item.category_title,
    info: item.original_owner ? [{ title: 'Original Owner', value: item.original_owner }] : [],
    isOriginalOwner: item.is_original_owner,
    history: owners,
    timesTraded: Math.max(0, owners.length - 1),
    uniqueCirculation: 0,
    season: null,
    level: null,
    isDuped: item.is_duplicated
  }
}

export function ScanDatePicker({ date, onChange }: { date: string; onChange: (date: string) => void }): React.JSX.Element {
  const { data } = useInventory()
  const [days, setDays] = useState<string[] | null>(null)
  const userId = data!.user_id

  useEffect(() => {
    let stale = false
    setDays(null)
    inventoryApi.scans(userId).then((scans) => {
      if (stale) return
      const unique = [...new Set(scans.map((scan) => utcDay(scan.created_at)))].filter((day) => day >= INVENTORY_HISTORY_START)
      setDays(unique.sort().reverse())
    })
    return () => {
      stale = true
    }
  }, [userId])

  const groups = [
    { options: [{ value: '', label: 'Latest scan' }] },
    ...(days?.length ? [{ label: 'Scan dates (UTC)', options: days.map((day) => ({ value: day, label: formatDay(day) })) }] : [])
  ]
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0 text-sm text-secondary-text">Viewing date (UTC)</span>
      <FieldSelect value={date} groups={groups} onChange={onChange} label="Viewing date (UTC)" className="w-44 bg-tertiary-bg" />
    </div>
  )
}

function CurrentOwner({ item }: { item: HistoricalInventoryItem }): React.JSX.Element {
  const { fetchProfiles } = useInventory()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ data?: ItemOwnerData; error?: string } | null>(null)

  useEffect(() => {
    let stale = false
    setResult(null)
    inventoryApi
      .owner(item.item_id, item.branch_id)
      .then((data) => {
        if (stale) return
        if (!data?.owners?.length) throw new Error('This copy could not be found.')
        fetchProfiles(data.owners.map((owner) => owner.user_id))
        setResult({ data })
      })
      .catch((error: unknown) => !stale && setResult({ error: error instanceof Error ? error.message : 'Unable to find the owner.' }))
    return () => {
      stale = true
    }
  }, [item.item_id, item.branch_id, attempt, fetchProfiles])

  if (!result) return <p className="text-sm text-secondary-text">Finding current owner...</p>
  if (result.error || !result.data) {
    return (
      <div>
        <p className="text-sm text-status-error">{result.error}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </Button>
      </div>
    )
  }
  const { duplicated_since, owners } = result.data
  return (
    <div className="space-y-3 text-sm">
      {duplicated_since && <p className="text-primary-text">Duplicated since this scan. Known owners of each copy:</p>}
      {(duplicated_since ? owners : owners.slice(0, 1)).map((owner, index) => (
        <div key={`${owner.user_id}-${index}`} className="flex gap-3">
          <TradeAvatar userId={owner.user_id} />
          <div className="min-w-0">
            <OwnerLink userId={owner.user_id} />
            <p className="text-secondary-text">
              {owner.still_held === false
                ? owner.left_at !== null
                  ? `Traded away since ${formatUtc(owner.left_at)}`
                  : 'Traded away; date unknown'
                : owner.still_held === true
                  ? 'Still held at their latest scan'
                  : 'Current ownership unknown'}
            </p>
            {owner.last_seen !== null && <p className="text-secondary-text">Last seen {formatUtc(owner.last_seen)}</p>}
          </div>
        </div>
      ))}
    </div>
  )
}

export function HistoricalItems({ date }: { date: string }): React.JSX.Element {
  const { data, fetchProfiles } = useInventory()
  const userId = data!.user_id
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ date: string; data?: InventoryHistoryData | null; error?: string } | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('created-desc')
  const [page, setPage] = useState(1)
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null)

  useEffect(() => {
    let stale = false
    inventoryApi
      .history(userId, date)
      .then((history) => {
        if (stale) return
        setResult({ date, data: history })
        if (history) fetchProfiles(history.items.flatMap((item) => (item.original_owner ? [item.original_owner] : [])))
      })
      .catch((error: unknown) => !stale && setResult({ date, error: error instanceof Error ? error.message : 'Unable to load inventory history.' }))
    return () => {
      stale = true
    }
  }, [userId, date, attempt, fetchProfiles])

  const selected = result?.date === date ? result : null
  const items = useMemo(() => selected?.data?.items ?? [], [selected])
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return items
      .filter((item) => !query || item.title.toLowerCase().includes(query) || item.category_title.toLowerCase().includes(query))
      .sort((a, b) =>
        sort === 'alpha-asc'
          ? a.title.localeCompare(b.title)
          : sort === 'alpha-desc'
            ? b.title.localeCompare(a.title)
            : sort === 'created-asc'
              ? a.held_since - b.held_since
              : b.held_since - a.held_since
      )
  }, [items, search, sort])
  const pages = Math.ceil(filtered.length / PAGE_SIZE)
  const current = Math.min(page, Math.max(1, pages))
  const shown = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  if (!selected) return <EmptyState status={{ icon: 'spinner', tone: 'neutral', title: 'Loading inventory history', description: `Fetching the inventory as of ${formatDay(date)}.` }} />
  if (selected.error)
    return <EmptyState status={{ icon: 'search', tone: 'error', title: "Couldn't load this date", description: selected.error, action: { label: 'Try again', onClick: () => setAttempt((n) => n + 1) } }} />
  if (!selected.data)
    return (
      <EmptyState
        status={{
          icon: 'search',
          tone: 'neutral',
          title: `No recorded inventory as of ${formatDay(date)}`,
          description: 'Choose a later date or return to the latest scan. History starts with scans after tracking began.'
        }}
      />
    )

  return (
    <div className="space-y-4">
      <div className="grid gap-3 @2xl:grid-cols-[minmax(0,1fr)_14rem]">
        <SearchField value={search} onChange={(value) => (setSearch(value), setPage(1))} placeholder="Search items..." />
        <FieldSelect value={sort} groups={SORTS} onChange={(value) => (setSort(value), setPage(1))} label="Sort" />
      </div>
      <div>
        <h3 className="text-lg font-semibold text-primary-text">Inventory as of {formatUtc(selected.data.as_of)}</h3>
        <p className="mt-1 text-sm text-secondary-text">{search ? `Found ${filtered.length} items` : `Total Items: ${items.length}`}</p>
      </div>
      <Pager page={current} count={pages} onChange={setPage} />
      {!filtered.length ? (
        <p className="py-8 text-center text-secondary-text">{items.length ? 'No items found matching your criteria.' : 'No items in this inventory.'}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2 @6xl:grid-cols-3 @7xl:grid-cols-4">
          {shown.map((item) => (
            <InventoryItemCard
              key={`${item.item_id}-${item.branch_id}`}
              item={toInventoryItem(item)}
              onHistory={setHistoryItem}
              actions={
                <Popover>
                  <PopoverTrigger asChild>
                    <Button size="sm" variant="secondary">
                      Current owner
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="max-h-96 w-80 overflow-y-auto p-4">
                    <p className="mb-3 font-semibold text-primary-text">Current owner</p>
                    <CurrentOwner item={item} />
                  </PopoverContent>
                </Popover>
              }
            />
          ))}
        </div>
      )}
      <Pager page={current} count={pages} onChange={setPage} />
      <OwnershipHistoryDialog item={historyItem} onClose={() => setHistoryItem(null)} />
    </div>
  )
}
