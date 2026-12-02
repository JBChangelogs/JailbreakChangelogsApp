import { useEffect, useMemo, useState } from 'react'
import { Popover, PopoverAnchor, PopoverContent } from '@renderer/components/ui/popover'
import { SearchInput } from '@renderer/components/ui/search-input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { VirtualGrid } from '@renderer/components/ui/virtual-grid'
import { useCurrentUser } from '@renderer/hooks/useCurrentUser'
import { useItems } from '@renderer/hooks/useItems'
import { filterAndSortItems } from '@renderer/lib/itemBrowse'
import { formatFullValue, getItemImagePath, handleImageError, ITEM_TYPE_FILTERS, parseCashValue } from '@renderer/lib/itemValueUtils'
import { robloxInventoryApi, type UserInventoryItem } from '@renderer/lib/robloxInventoryApi'
import type { Item } from '@shared/item'
import type { Condition } from './TradeSidePanel'

type Source = 'catalog' | 'inventory'

const TYPE_OPTIONS = [{ value: 'all', label: 'All Types' }, ...ITEM_TYPE_FILTERS.map((f) => ({ value: f.value, label: f.label }))]
const CONDITION_OPTIONS: readonly { value: Condition; label: string }[] = [
  { value: 'clean', label: 'Clean' },
  { value: 'duped', label: 'Duped' },
  { value: 'og', label: 'OG' }
]
const NONE: ReadonlySet<string> = new Set()

interface Row {
  item: Item
  key: string
  condition: Condition
}

export function ItemPicker({
  at,
  onClose,
  onPick
}: {
  at: { x: number; y: number } | null
  onClose: () => void
  onPick: (item: Item, condition: Condition) => void
}): React.JSX.Element {
  const anchor = useMemo(
    () => ({ current: { getBoundingClientRect: () => DOMRect.fromRect({ x: at?.x ?? 0, y: at?.y ?? 0, width: 0, height: 0 }) } }),
    [at]
  )
  return (
    <Popover open={!!at} onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent align="start" collisionPadding={12} className="w-96 p-0">
        {at && <PickerBody onPick={onPick} />}
      </PopoverContent>
    </Popover>
  )
}

function PickerBody({ onPick }: { onPick: (item: Item, condition: Condition) => void }): React.JSX.Element {
  const { items, loading } = useItems()
  const { user } = useCurrentUser()
  const robloxId = user?.roblox?.roblox_id
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const [condition, setCondition] = useState<Condition>('clean')
  const [source, setSource] = useState<Source>('catalog')
  const [inventory, setInventory] = useState<UserInventoryItem[] | null>(null)
  const [inventoryError, setInventoryError] = useState<string | null>(null)
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null)
  const inventoryMode = source === 'inventory' && !!robloxId

  useEffect(() => {
    if (!inventoryMode || inventory !== null || !robloxId) return
    robloxInventoryApi
      .fetchUserInventory(robloxId)
      .then((res) => setInventory(res.items))
      .catch((err: unknown) => setInventoryError(err instanceof Error ? err.message : 'Failed to load inventory'))
  }, [inventoryMode, inventory, robloxId])

  const rows = useMemo<Row[]>(() => {
    const filtered = filterAndSortItems(items, {
      search,
      types: type === 'all' ? NONE : new Set([type]),
      demand: NONE,
      trend: NONE,
      sort: condition === 'duped' && !inventoryMode ? 'duped-desc' : 'cash-desc'
    })
    if (!inventoryMode) return filtered.map((item) => ({ item, key: String(item.id), condition }))
    if (!inventory) return []
    const order = new Map(filtered.map((item, i) => [item.id, i]))
    return inventory
      .filter((row) => order.has(row.itemId))
      .sort((a, b) => order.get(a.itemId)! - order.get(b.itemId)!)
      .map((row) => ({
        item: filtered[order.get(row.itemId)!],
        key: `${row.itemId}:${row.duped}:${row.og}`,
        condition: row.duped ? 'duped' : row.og ? 'og' : 'clean'
      }))
  }, [items, search, type, condition, inventoryMode, inventory])

  return (
    <div
      className="flex flex-col"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && rows[0]) onPick(rows[0].item, rows[0].condition)
      }}
    >
      <div className="flex flex-col gap-2 border-b border-border-primary p-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search items..." />
        <div className="flex h-8 items-center gap-1.5">
          <div
            className={`flex h-full rounded-lg border border-border-card bg-secondary-bg p-0.5 ${inventoryMode ? 'pointer-events-none opacity-40' : ''}`}
          >
            {CONDITION_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setCondition(option.value)}
                className={`rounded-md px-2.5 text-xs font-medium transition-colors ${
                  condition === option.value ? 'bg-tab-active text-primary-text' : 'text-secondary-text hover:text-primary-text'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-full min-w-0 flex-1 items-center justify-between gap-1 rounded-lg border border-border-card bg-secondary-bg px-2.5 text-xs font-medium text-primary-text transition-colors hover:border-border-focus"
              >
                <span className="truncate">{TYPE_OPTIONS.find((o) => o.value === type)?.label}</span>
                <svg className="h-3.5 w-3.5 shrink-0 text-secondary-text" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuRadioGroup value={type} onValueChange={setType}>
                {TYPE_OPTIONS.map((option) => (
                  <DropdownMenuRadioItem key={option.value} value={option.value}>
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {robloxId && (
            <button
              type="button"
              aria-pressed={inventoryMode}
              onClick={() => setSource(inventoryMode ? 'catalog' : 'inventory')}
              className={`h-full shrink-0 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                inventoryMode
                  ? 'border-button-info bg-button-info/15 text-primary-text'
                  : 'border-border-card bg-secondary-bg text-secondary-text hover:text-primary-text'
              }`}
            >
              My Inventory
            </button>
          )}
        </div>
      </div>
      <div ref={setScrollElement} className="h-80 overflow-y-auto p-1">
        {(loading || (inventoryMode && !inventory && !inventoryError)) && (
          <p className="py-6 text-center text-xs text-quaternary-text">Loading…</p>
        )}
        {inventoryError && <p className="py-6 text-center text-xs text-form-error">{inventoryError}</p>}
        {!loading && rows.length === 0 && (!inventoryMode || inventory) && (
          <p className="py-6 text-center text-xs text-quaternary-text">No items found.</p>
        )}
        <VirtualGrid
          items={rows}
          getKey={(row) => row.key}
          scrollElement={scrollElement}
          minColumnWidth={10000}
          gap={0}
          estimateRowHeight={44}
          renderItem={(row) => <PickerRow row={row} onPick={onPick} />}
        />
      </div>
    </div>
  )
}

function PickerRow({ row, onPick }: { row: Row; onPick: (item: Item, condition: Condition) => void }): React.JSX.Element {
  const { item, condition } = row
  const value = condition === 'duped' ? item.duped_value : item.cash_value
  return (
    <button
      type="button"
      onClick={() => onPick(item, condition)}
      className="flex h-11 w-full items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-tertiary-bg focus-visible:bg-tertiary-bg focus-visible:outline-none"
    >
      <img
        src={getItemImagePath(item.type, item.name)}
        alt=""
        onError={handleImageError}
        loading="lazy"
        draggable={false}
        className="h-8 w-14 shrink-0 rounded-md object-cover"
      />
      <span className="min-w-0 flex-1 truncate text-sm text-primary-text">
        {item.name}
        {condition !== 'clean' && (
          <span className="ml-1 text-xs text-secondary-text">({condition === 'og' ? 'OG' : 'duped'})</span>
        )}
      </span>
      <span className="shrink-0 text-xs font-semibold text-primary-text tabular-nums">
        {parseCashValue(value) > 0 ? formatFullValue(value) : 'N/A'}
      </span>
    </button>
  )
}
