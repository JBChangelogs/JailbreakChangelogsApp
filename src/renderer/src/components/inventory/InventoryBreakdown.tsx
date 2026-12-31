import { useMemo, useRef, useState } from 'react'
import { Switch } from '@renderer/components/ui/switch'
import { getCategoryColor } from '@renderer/lib/categoryIcons'
import { useTabState } from '@renderer/contexts/TabsContext'
import { dupedValue as snapshotDupedValue } from '@renderer/lib/inventoryApi'
import { parseCashValue } from '@renderer/lib/itemValueUtils'
import { cn } from '@renderer/lib/utils'
import {
  CategoryDot,
  CategoryPieCard,
  InfoTip,
  SearchableList,
  TipRow,
  byTypeThenName,
  formatCount,
  formatPercentage,
  type ListEntry,
  type PieEntry
} from './InventoryParts'
import { useInventory } from './InventoryContext'

const UNVERIFIABLE = new Set([903, 902, 145, 534, 778, 293, 467, 587, 713, 653, 171, 174, 655, 204, 709, 142, 152])
const UNOBTAINABLE = new Set([176, 185, 187, 256, 357, 708, 710, 711, 945])
const HYPER = /^(Hyper(?:Blue|Diamond|Green|Orange|Pink|Purple|Red|Yellow)) Level ([1-5])$/
const usd = (value: number): string => `$${new Intl.NumberFormat('en-US').format(value)}`

interface TypeProgress {
  type: string
  total: number
  owned: number
  ogOwned: number
  missingCount: number
  percentage: number
}

function useBreakdownStats(countLowerLevels: boolean) {
  const { data, networth, items } = useInventory()
  const inventory = data!
  const latest = networth[0] ?? null

  return useMemo(() => {
    const categoryValues: Record<string, number> = {}
    if (latest?.percentages && latest.inventory_value) {
      for (const [category, percentage] of Object.entries(latest.percentages)) categoryValues[category] = (percentage / 100) * latest.inventory_value
    }
    const sortedCategories = Object.entries(latest?.percentages ?? {}).sort(([, a], [, b]) => b - a)

    let duplicateValues: Record<string, number> = {}
    if (latest?.duplicates_value != null && latest.duplicates_percentages) {
      duplicateValues = Object.fromEntries(
        Object.entries(latest.duplicates_percentages).map(([category, percentage]) => [category, (percentage / 100) * latest.duplicates_value!])
      )
    } else {
      const byId = new Map(items.map((item) => [item.id, item]))
      for (const item of inventory.duplicates) {
        const catalog = byId.get(item.item_id)
        const value = catalog?.duped_value ? Math.max(0, parseCashValue(catalog.duped_value)) : snapshotDupedValue(item)
        duplicateValues[item.categoryTitle] = (duplicateValues[item.categoryTitle] ?? 0) + value
      }
    }
    const duplicateTotal = Object.values(duplicateValues).reduce((sum, value) => sum + value, 0)
    const sortedDuplicates = Object.entries(
      duplicateTotal > 0
        ? Object.fromEntries(Object.entries(duplicateValues).map(([category, value]) => [category, (value / duplicateTotal) * 100]))
        : (latest?.duplicates_percentages ?? {})
    ).sort(([, a], [, b]) => b - a)

    const owned = new Set([...inventory.data, ...inventory.duplicates].flatMap((item) => [item.item_id, item.parent_id ?? item.item_id]))
    const ogOwned = new Set(inventory.data.filter((item) => item.isOriginalOwner).flatMap((item) => [item.item_id, item.parent_id ?? item.item_id]))
    const eligible = items.filter((item) => !UNOBTAINABLE.has(item.id))
    const entry = (item: { id: number; name: string; type: string }): ListEntry => ({ id: item.id, name: item.name, type: item.type?.trim() || 'Unknown' })
    const unobtainable = items.filter((item) => UNOBTAINABLE.has(item.id)).map(entry).sort(byTypeThenName)
    const unverifiable = eligible.filter((item) => UNVERIFIABLE.has(item.id)).map(entry).sort(byTypeThenName)

    const effectiveOwned = new Set(owned)
    if (countLowerLevels) {
      const hypers = eligible.flatMap((item) => {
        const match = item.name.match(HYPER)
        return item.type?.trim().toLowerCase() === 'hyperchrome' && match ? [{ id: item.id, color: match[1], level: Number(match[2]) }] : []
      })
      const highest = new Map<string, number>()
      for (const hyper of hypers) if (owned.has(hyper.id)) highest.set(hyper.color, Math.max(highest.get(hyper.color) ?? 0, hyper.level))
      for (const hyper of hypers) if (hyper.level <= (highest.get(hyper.color) ?? 0)) effectiveOwned.add(hyper.id)
    }
    UNVERIFIABLE.forEach((id) => effectiveOwned.add(id))
    const effectiveOg = new Set(ogOwned)
    UNVERIFIABLE.forEach((id) => effectiveOg.add(id))
    const credited = eligible.filter((item) => effectiveOwned.has(item.id) && !owned.has(item.id) && !UNVERIFIABLE.has(item.id)).length

    const byType = new Map<string, typeof eligible>()
    for (const item of eligible) {
      const type = item.type?.trim() || 'Unknown'
      byType.set(type, [...(byType.get(type) ?? []), item])
    }
    const typeProgress: TypeProgress[] = [...byType.entries()]
      .map(([type, list]) => {
        const ownedCount = list.filter((item) => effectiveOwned.has(item.id)).length
        return {
          type,
          total: list.length,
          owned: ownedCount,
          ogOwned: list.filter((item) => effectiveOg.has(item.id)).length,
          missingCount: list.length - ownedCount,
          percentage: list.length ? (ownedCount / list.length) * 100 : 0
        }
      })
      .sort((a, b) => b.percentage - a.percentage || b.owned - a.owned || b.total - a.total || a.type.localeCompare(b.type))

    const total = eligible.length
    const ownedTotal = eligible.filter((item) => effectiveOwned.has(item.id)).length
    const ogTotal = eligible.filter((item) => effectiveOg.has(item.id)).length
    const missing = eligible.filter((item) => !UNVERIFIABLE.has(item.id) && !effectiveOwned.has(item.id)).map(entry).sort(byTypeThenName)
    const ogMissing = eligible.filter((item) => !ogOwned.has(item.id) && !UNVERIFIABLE.has(item.id)).map(entry).sort(byTypeThenName)

    return {
      latest,
      categoryValues,
      sortedCategories,
      duplicateValues,
      sortedDuplicates,
      duplicatesValue: latest?.duplicates_value ?? duplicateTotal,
      unobtainable,
      unverifiable,
      credited,
      typeProgress,
      overall: { total, owned: ownedTotal, missingCount: total - ownedTotal, percentage: total ? (ownedTotal / total) * 100 : 0 },
      og: { total, ogOwned: ogTotal, ogMissing: total - ogTotal, percentage: total ? (ogTotal / total) * 100 : 0 },
      missing,
      ogMissing
    }
  }, [inventory, latest, items, countLowerLevels])
}

type BreakdownView = 'collection' | 'og' | 'value' | 'duped'

const fraction = (a: number, b: number): string => `${formatCount(a)}/${formatCount(b)}`

function ViewSwitch({ value, options, onChange }: { value: BreakdownView; options: { value: BreakdownView; label: string }[]; onChange: (value: BreakdownView) => void }): React.JSX.Element {
  return (
    <div role="tablist" aria-label="Breakdown view" className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border-card bg-tertiary-bg p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-8 shrink-0 cursor-pointer rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors',
            option.value === value ? 'bg-button-info text-form-button-text' : 'text-secondary-text hover:bg-quaternary-bg hover:text-primary-text'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function Headline({ stats }: { stats: { label: string; value: string; strong?: boolean }[] }): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0">
          <div className="text-xs font-medium text-secondary-text">{stat.label}</div>
          <div className={cn('font-bold text-primary-text tabular-nums', stat.strong ? 'text-3xl' : 'text-xl')}>{stat.value}</div>
        </div>
      ))}
    </div>
  )
}

interface CategoryRow {
  type: string
  fill: number
  primary: string
  secondary: string
  note?: string
}

function CategoryRows({ rows }: { rows: CategoryRow[] }): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-1 @2xl:grid-cols-2">
      {rows.map((row) => (
        <div key={row.type} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-2 transition-colors hover:bg-tertiary-bg">
          <div className="flex min-w-0 items-center gap-2">
            <CategoryDot type={row.type} />
            <span className="truncate text-sm font-medium text-primary-text">{row.type}</span>
            {row.note && <InfoTip className="h-3.5 w-3.5">{row.note}</InfoTip>}
          </div>
          <div className="flex items-baseline gap-2 text-right tabular-nums">
            <span className="text-sm font-semibold text-primary-text">{row.primary}</span>
            <span className="w-14 text-xs text-secondary-text">{row.secondary}</span>
          </div>
          <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-quaternary-bg">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(row.fill, row.fill > 0 ? 1.5 : 0))}%`, backgroundColor: getCategoryColor(row.type) }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function Panel({ children, chart }: { children: React.ReactNode; chart?: React.ReactNode }): React.JSX.Element {
  const panel = <div className="min-w-0 space-y-5 rounded-xl border border-border-card bg-tertiary-bg/40 p-4 @xl:p-5">{children}</div>
  if (!chart) return panel
  return (
    <div className="grid grid-cols-1 gap-5 @5xl:grid-cols-[minmax(0,1fr)_17rem]">
      {panel}
      {chart}
    </div>
  )
}

function ValuePanel({ total, totalLabel, chartTitle, sorted, values }: { total: number; totalLabel: string; chartTitle: string; sorted: [string, number][]; values: Record<string, number> }): React.JSX.Element {
  if (!sorted.length) return <p className="py-10 text-center text-secondary-text">No breakdown available for this inventory.</p>
  const top = sorted[0]
  const data: PieEntry[] = sorted.map(([category, percentage]) => ({ category, value: percentage, amount: values[category] ?? 0, fill: getCategoryColor(category) }))
  return (
    <Panel
      chart={
        <CategoryPieCard
          title={chartTitle}
          data={data}
          rows={(entry) => (
            <>
              <TipRow label="Percentage" value={`${formatPercentage(entry.value)}%`} />
              <TipRow label="Value" value={usd(Number(entry.amount) || 0)} />
            </>
          )}
        />
      }
    >
      <Headline
        stats={[
          { label: totalLabel, value: usd(total), strong: true },
          { label: 'Categories', value: formatCount(sorted.length) },
          { label: 'Largest', value: `${top[0]} · ${formatPercentage(top[1])}%` }
        ]}
      />
      <CategoryRows
        rows={sorted.map(([category, percentage]) => ({
          type: category,
          fill: percentage,
          primary: usd(values[category] ?? 0),
          secondary: `${formatPercentage(percentage)}%`
        }))}
      />
    </Panel>
  )
}

export function InventoryBreakdown(): React.JSX.Element {
  const [countLowerLevels, setCountLowerLevels] = useTabState<boolean>('inventory.hyperchromeLowerLevels', true)
  const [view, setView] = useTabState<BreakdownView>('inventory.breakdownView', 'collection')
  const stats = useBreakdownStats(countLowerLevels)
  const [unverifiableOpen, setUnverifiableOpen] = useState(false)
  const unverifiableRef = useRef<HTMLDivElement>(null)

  if (!stats.latest?.percentages) {
    return (
      <div className="rounded-lg border border-border-card bg-secondary-bg p-8 text-center">
        <p className="text-secondary-text">No breakdown data available for this inventory.</p>
      </div>
    )
  }

  const hasDuped = stats.duplicatesValue != null && stats.sortedDuplicates.length > 0
  const options: { value: BreakdownView; label: string }[] = [
    { value: 'collection', label: 'Collection' },
    { value: 'og', label: 'OG owned' },
    { value: 'value', label: 'Value' },
    ...(hasDuped ? [{ value: 'duped' as const, label: 'Duped value' }] : [])
  ]
  const current = options.some((option) => option.value === view) ? view : 'collection'
  const { overall, og, typeProgress } = stats

  const viewUnverifiable = (): void => {
    setView('collection')
    setUnverifiableOpen(true)
    requestAnimationFrame(() => unverifiableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const unverifiableHelper =
    stats.unverifiable.length > 0 ? (
      <>
        {formatCount(stats.unverifiable.length)} unverifiable items are assumed owned and hidden from this list.
        <button type="button" onClick={viewUnverifiable} className="ml-1.5 cursor-pointer text-link hover:underline">
          View them
        </button>
      </>
    ) : undefined

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ViewSwitch value={current} options={options} onChange={setView} />
        {current === 'collection' && overall.total > 0 && (
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-secondary-text">
            <Switch checked={countLowerLevels} onCheckedChange={setCountLowerLevels} aria-label="Count lower Hyperchrome levels" />
            <span className="text-primary-text">Count lower Hyperchrome levels</span>
            <InfoTip>
              {countLowerLevels
                ? `Your highest level of each Hyperchrome color also counts its lower levels.${stats.credited > 0 ? ` ${formatCount(stats.credited)} lower ${stats.credited === 1 ? 'level is' : 'levels are'} counted.` : ''}`
                : 'Each Hyperchrome level only counts if it is in this inventory.'}
            </InfoTip>
          </label>
        )}
      </div>

      {current === 'collection' &&
        (overall.total === 0 ? (
          <p className="py-10 text-center text-secondary-text">No items found.</p>
        ) : (
          <>
            <Panel
              chart={
                <CategoryPieCard
                  title="Collected items by category"
                  isEmpty={overall.owned === 0}
                  emptyMessage="No collected items."
                  data={typeProgress
                    .filter((entry) => entry.owned > 0)
                    .map((entry) => ({ category: entry.type, value: entry.owned, total: entry.total, missingCount: entry.missingCount, percentage: entry.percentage, fill: getCategoryColor(entry.type) }))}
                  rows={(entry) => (
                    <>
                      <TipRow label="Collected" value={fraction(entry.value, Number(entry.total))} />
                      <TipRow label="Missing" value={fraction(Number(entry.missingCount), Number(entry.total))} />
                      <TipRow label="Completion" value={`${formatPercentage(Number(entry.percentage))}%`} />
                    </>
                  )}
                />
              }
            >
              <Headline
                stats={[
                  { label: 'Completion', value: `${formatPercentage(overall.percentage)}%`, strong: true },
                  { label: 'Collected', value: fraction(overall.owned, overall.total) },
                  { label: 'Missing', value: formatCount(overall.missingCount) }
                ]}
              />
              <div className="h-3 overflow-hidden rounded-full bg-quaternary-bg">
                <div className="h-full rounded-full bg-button-info" style={{ width: `${overall.percentage}%` }} />
              </div>
              <CategoryRows
                rows={typeProgress.map((entry) => ({
                  type: entry.type,
                  fill: entry.percentage,
                  primary: fraction(entry.owned, entry.total),
                  secondary: `${formatPercentage(entry.percentage)}%`,
                  note: entry.type.toLowerCase() === 'hyperchrome' ? (countLowerLevels ? 'Lower levels included' : 'Owned levels only') : undefined
                }))}
              />
              {stats.unobtainable.length > 0 && (
                <p className="text-xs text-secondary-text">{formatCount(stats.unobtainable.length)} unobtainable or legacy items don&apos;t count toward completion.</p>
              )}
            </Panel>
            <SearchableList
              title="Missing Items"
              items={stats.missing}
              searchPlaceholder="Search missing items..."
              emptyMessage="You have every item in this filter."
              noResultsMessage="No missing items match your search."
              helper={unverifiableHelper}
            />
            {stats.unverifiable.length > 0 && (
              <SearchableList
                title="Unverifiable Items"
                collapsible
                open={unverifiableOpen}
                onOpenChange={setUnverifiableOpen}
                sectionRef={unverifiableRef}
                description="Inventory scans can’t confirm these items."
                items={stats.unverifiable}
                searchPlaceholder="Search unverifiable items..."
                emptyMessage="No unverifiable items found."
                noResultsMessage="No unverifiable items match your search."
              />
            )}
            {stats.unobtainable.length > 0 && (
              <SearchableList
                title="Unobtainable / Legacy Items"
                collapsible
                description="These items can no longer be earned or traded. They don’t count toward completion, even if owned."
                items={stats.unobtainable}
                searchPlaceholder="Search legacy items..."
                emptyMessage="No legacy items found."
                noResultsMessage="No legacy items match your search."
              />
            )}
          </>
        ))}

      {current === 'og' && (
        <>
          <Panel
            chart={
              <CategoryPieCard
                title="OG items by category"
                isEmpty={og.ogOwned === 0}
                emptyMessage="No OG owned items."
                data={typeProgress
                  .filter((entry) => entry.ogOwned > 0)
                  .map((entry) => ({ category: entry.type, value: entry.ogOwned, total: entry.total, percentage: entry.total ? (entry.ogOwned / entry.total) * 100 : 0, fill: getCategoryColor(entry.type) }))}
                rows={(entry) => (
                  <>
                    <TipRow label="OG owned" value={fraction(entry.value, Number(entry.total))} />
                    <TipRow label="Completion" value={`${formatPercentage(Number(entry.percentage))}%`} />
                  </>
                )}
              />
            }
          >
            <Headline
              stats={[
                { label: 'OG completion', value: `${formatPercentage(og.percentage)}%`, strong: true },
                { label: 'OG owned', value: fraction(og.ogOwned, og.total) },
                { label: 'Not OG', value: formatCount(og.ogMissing) }
              ]}
            />
            <div className="h-3 overflow-hidden rounded-full bg-quaternary-bg">
              <div className="h-full rounded-full bg-button-info" style={{ width: `${og.percentage}%` }} />
            </div>
            <CategoryRows
              rows={typeProgress.map((entry) => {
                const percentage = entry.total ? (entry.ogOwned / entry.total) * 100 : 0
                return { type: entry.type, fill: percentage, primary: fraction(entry.ogOwned, entry.total), secondary: `${formatPercentage(percentage)}%` }
              })}
            />
            <p className="text-xs text-secondary-text">Items in this inventory where this player is recorded as the original owner.</p>
          </Panel>
          <SearchableList
            title="Missing OG Items"
            items={stats.ogMissing}
            searchPlaceholder="Search missing OG items..."
            emptyMessage="This player is the original owner of every item in Jailbreak."
            noResultsMessage="No items match your search."
            helper={unverifiableHelper}
          />
        </>
      )}

      {current === 'value' && <ValuePanel total={stats.latest.inventory_value ?? 0} totalLabel="Clean inventory value" chartTitle="Value by category" sorted={stats.sortedCategories} values={stats.categoryValues} />}
      {current === 'duped' && <ValuePanel total={stats.duplicatesValue ?? 0} totalLabel="Duped value" chartTitle="Duped value by category" sorted={stats.sortedDuplicates} values={stats.duplicateValues} />}
    </div>
  )
}
