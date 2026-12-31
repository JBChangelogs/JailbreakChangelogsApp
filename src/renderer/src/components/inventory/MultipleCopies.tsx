import { useEffect, useMemo, useState } from 'react'
import { parseCashValue } from '@renderer/lib/itemValueUtils'
import { copyKey, infoValue, type InventoryItem } from '@renderer/lib/inventoryApi'
import { CategoryChip, FieldLabel, FieldSelect, Pager, SearchField, type SelectGroup } from './InventoryParts'
import { useInventory } from './InventoryContext'
import { InventoryItemCard, OwnershipHistoryDialog, useCopyNumbers } from './InventoryItems'

const SORTS: SelectGroup[] = [
  {
    label: 'Copies',
    options: [
      { value: 'count-desc', label: 'Most Copies First' },
      { value: 'count-asc', label: 'Least Copies First' }
    ]
  },
  {
    label: 'Date',
    options: [
      { value: 'created-asc', label: 'Oldest First' },
      { value: 'created-desc', label: 'Newest First' }
    ]
  },
  {
    label: 'Values',
    options: [
      { value: 'cash-desc', label: 'Cash Value (High to Low)' },
      { value: 'cash-asc', label: 'Cash Value (Low to High)' },
      { value: 'duped-desc', label: 'Duped Value (High to Low)' },
      { value: 'duped-asc', label: 'Duped Value (Low to High)' }
    ]
  },
  {
    label: 'Alphabetical',
    options: [
      { value: 'alpha-asc', label: 'A-Z' },
      { value: 'alpha-desc', label: 'Z-A' }
    ]
  }
]

const RANK_STYLES: Record<number, string> = {
  1: 'linear-gradient(to right, hsl(45 100% 50%), hsl(45 100% 45%))',
  2: 'linear-gradient(to right, hsl(0 0% 75%), hsl(0 0% 65%))',
  3: 'linear-gradient(to right, hsl(30 100% 50%), hsl(30 100% 45%))'
}

const PAGE_SIZE = 16

export function MultipleCopies(): React.JSX.Element {
  const { data, itemsById } = useInventory()
  const inventory = data!
  const all = useMemo(() => [...inventory.data, ...inventory.duplicates], [inventory])
  const { counts, orders } = useCopyNumbers(all)
  const [leaderboardSearch, setLeaderboardSearch] = useState('')
  const [leaderboardCategory, setLeaderboardCategory] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState('count-desc')
  const [page, setPage] = useState(1)
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null)

  const multi = useMemo(() => all.filter((item) => (counts.get(copyKey(item)) ?? 0) > 1), [all, counts])
  const leaderboard = useMemo(() => {
    const rows: { title: string; category: string; itemId: number; count: number }[] = []
    counts.forEach((count, key) => {
      if (count < 2) return
      const [cat, title, itemId] = JSON.parse(key) as [string, string, number]
      rows.push({ title, category: cat, itemId, count })
    })
    return rows.sort((a, b) => b.count - a.count).slice(0, 100)
  }, [counts])
  const categories = useMemo(() => [...new Set(multi.map((item) => item.categoryTitle).filter(Boolean))].sort(), [multi])
  const categoryOptions = (allLabel: string): SelectGroup[] => [{ options: [{ value: 'all', label: allLabel }, ...categories.map((c) => ({ value: c, label: c }))] }]

  const leaderboardRows = useMemo(() => {
    const q = leaderboardSearch.trim().toLowerCase()
    return leaderboard
      .map((row, index) => ({ ...row, rank: index + 1 }))
      .filter((row) => (!leaderboardCategory || row.category === leaderboardCategory) && (!q || row.title.toLowerCase().includes(q) || row.category.toLowerCase().includes(q)))
  }, [leaderboard, leaderboardSearch, leaderboardCategory])

  const cards = useMemo(() => {
    const q = search.trim().toLowerCase()
    const value = (item: InventoryItem, field: 'cash_value' | 'duped_value'): number => {
      const catalog = itemsById.get(item.item_id)
      return parseCashValue(catalog ? catalog[field] : (infoValue(item, field === 'cash_value' ? 'Cash Value' : 'Duped Value') ?? null))
    }
    const created = (item: InventoryItem): string => infoValue(item, 'Created At') ?? '0'
    const count = (item: InventoryItem): number => counts.get(copyKey(item)) ?? 0
    return multi
      .filter((item) => (!q || item.title.toLowerCase().includes(q) || item.categoryTitle.toLowerCase().includes(q)) && (!category || item.categoryTitle === category))
      .sort((a, b) => {
        switch (sort) {
          case 'count-desc':
            return count(b) - count(a)
          case 'count-asc':
            return count(a) - count(b)
          case 'created-asc':
            return created(a).localeCompare(created(b))
          case 'created-desc':
            return created(b).localeCompare(created(a))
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
          default:
            return 0
        }
      })
  }, [multi, search, category, sort, counts, itemsById])

  useEffect(() => setPage(1), [search, category, sort])

  if (leaderboard.length === 0) {
    return (
      <div className="rounded-lg border border-border-card bg-secondary-bg p-8 text-center">
        <p className="text-secondary-text">No items with multiple copies found in this inventory.</p>
      </div>
    )
  }

  const pages = Math.ceil(cards.length / PAGE_SIZE)
  const current = Math.min(page, Math.max(1, pages))
  const shown = cards.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div>
      <div className="mb-6">
        <h2 className="mb-4 text-xl font-semibold text-primary-text">Top Items by Copies</h2>
        <div className="mb-4 flex flex-col gap-4 @lg:flex-row">
          <SearchField value={leaderboardSearch} onChange={setLeaderboardSearch} placeholder="Search leaderboard..." className="flex-1" />
          <FieldSelect
            label="Filter leaderboard by category"
            value={leaderboardCategory || 'all'}
            groups={categoryOptions('All Categories')}
            onChange={(value) => setLeaderboardCategory(value === 'all' ? '' : value)}
            className="w-full @lg:w-1/3"
          />
        </div>
        {leaderboardSearch && (
          <p className="mb-3 text-xs text-secondary-text">
            Showing {leaderboardRows.length} of {leaderboard.length} items
          </p>
        )}
        {leaderboardRows.length > 0 ? (
          <div className="max-h-96 overflow-y-auto">
            {leaderboardRows.map((row) => (
              <div key={`${row.category}-${row.title}-${row.itemId}`} className="flex items-center justify-between border-b border-border-card/60 px-3 py-3 transition-colors hover:bg-tertiary-bg">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${row.rank <= 3 ? 'text-black' : 'text-primary-text'}`}
                    style={RANK_STYLES[row.rank] ? { background: RANK_STYLES[row.rank] } : undefined}
                  >
                    #{row.rank}
                  </span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-sm font-semibold text-primary-text">{row.title}</span>
                    <CategoryChip type={row.category} />
                  </div>
                </div>
                <span className="ml-2 text-sm font-bold whitespace-nowrap text-primary-text">{row.count}x</span>
              </div>
            ))}
          </div>
        ) : (
          leaderboardSearch && (
            <div className="rounded-lg border border-border-card bg-tertiary-bg p-4 text-center">
              <p className="text-sm text-secondary-text">No items found matching &quot;{leaderboardSearch}&quot;</p>
            </div>
          )
        )}
      </div>

      <div className="mb-4 grid w-full grid-cols-2 gap-4 @2xl:flex">
        <div className="col-span-2 w-full @2xl:w-1/3">
          <FieldLabel>Search items</FieldLabel>
          <SearchField value={search} onChange={setSearch} placeholder="Search items..." />
        </div>
        <div className="min-w-0 @2xl:w-1/3">
          <FieldLabel>Category</FieldLabel>
          <FieldSelect label="Filter by category" value={category || 'all'} groups={categoryOptions('All categories')} onChange={(value) => setCategory(value === 'all' ? '' : value)} />
        </div>
        <div className="min-w-0 @2xl:w-1/3">
          <FieldLabel>Sort by</FieldLabel>
          <FieldSelect label="Sort items" value={sort} groups={SORTS} onChange={setSort} />
        </div>
      </div>

      {cards.length === 0 ? (
        <p className="py-8 text-center text-secondary-text">No items found matching your criteria.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2 @6xl:grid-cols-3 @7xl:grid-cols-4">
            {shown.map((item) => (
              <InventoryItemCard key={item.id} item={item} copyNumber={orders.get(item.id)} onHistory={setHistoryItem} />
            ))}
          </div>
          <Pager page={current} count={pages} onChange={setPage} />
        </>
      )}
      <OwnershipHistoryDialog item={historyItem} onClose={() => setHistoryItem(null)} />
    </div>
  )
}
