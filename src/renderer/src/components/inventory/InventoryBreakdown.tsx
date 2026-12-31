import { useMemo, useRef, useState } from 'react'
import { Tabs } from '@renderer/components/ui/tabs'
import { getCategoryColor } from '@renderer/lib/categoryIcons'
import { useTabState } from '@renderer/contexts/TabsContext'
import { dupedValue as snapshotDupedValue } from '@renderer/lib/inventoryApi'
import { parseCashValue } from '@renderer/lib/itemValueUtils'
import {
  CategoryDot,
  CategoryPieCard,
  CategoryProgressBar,
  InfoTip,
  SearchableList,
  TipHeader,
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
      ogMissing,
      totalItems: (latest?.inventory_count ?? 0) + (latest?.duplicates_count ?? 0)
    }
  }, [inventory, latest, items, countLowerLevels])
}

function OverviewCard({ label, value, tip }: { label: string; value: string; tip?: string }): React.JSX.Element {
  return (
    <div className="rounded-lg border border-border-card bg-tertiary-bg p-4 text-center">
      <div className="mb-1 flex items-center justify-center gap-1.5 text-secondary-text">
        {label}
        {tip && <InfoTip>{tip}</InfoTip>}
      </div>
      <div className="text-xl font-bold text-primary-text">{value}</div>
    </div>
  )
}

function SummaryCards({ cards }: { cards: { label: string; value: string }[] }): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-3 @lg:grid-cols-3">
      {cards.map((card) => (
        <div key={card.label} className="rounded-lg border border-border-card bg-tertiary-bg p-3 text-center">
          <div className="mb-1 text-sm text-secondary-text">{card.label}</div>
          <div className="font-mono text-xl font-bold text-primary-text tabular-nums">{card.value}</div>
        </div>
      ))}
    </div>
  )
}

function TypeRows({ rows }: { rows: { type: string; sub?: string; top: string; bottom: string; bottomClass?: string }[] }): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-x-6 @2xl:grid-cols-2">
      {rows.map((row, index) => (
        <div
          key={row.type}
          className={`flex items-center justify-between gap-3 py-3 ${index === 0 ? '' : index === 1 ? 'border-t border-border-card/60 @2xl:border-t-0' : 'border-t border-border-card/60'}`}
        >
          <div className="flex items-center gap-2">
            <CategoryDot type={row.type} />
            <div>
              <span className="block font-medium text-primary-text">{row.type}</span>
              {row.sub && <span className="block text-sm text-secondary-text">{row.sub}</span>}
            </div>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-sm font-semibold text-primary-text">{row.top}</span>
            <span className={row.bottomClass ?? 'font-mono text-sm font-semibold text-primary-text tabular-nums'}>{row.bottom}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

const fraction = (a: number, b: number): string => `${formatCount(a)}/${formatCount(b)}`

function ValueBreakdown({
  title,
  pieTitle,
  description,
  sorted,
  values
}: {
  title: string
  pieTitle: string
  description: string
  sorted: [string, number][]
  values: Record<string, number>
}): React.JSX.Element {
  const data: PieEntry[] = sorted.map(([category, percentage]) => ({ category, value: percentage, amount: values[category] ?? 0, fill: getCategoryColor(category) }))
  return (
    <div className="grid grid-cols-1 gap-6 border-t border-border-card/60 pt-8 @5xl:grid-cols-12">
      <div className="space-y-4 @5xl:col-span-8">
        <div>
          <h4 className="text-lg font-semibold text-primary-text">{title}</h4>
          <p className="mt-1 leading-relaxed text-secondary-text">{description}</p>
        </div>
        {sorted.length > 0 ? (
          <>
            <CategoryProgressBar
              emptyMessage="No breakdown available for this inventory"
              entries={sorted.map(([category, percentage]) => ({
                key: category,
                widthPercent: percentage,
                color: getCategoryColor(category),
                tooltip: (
                  <div className="grid min-w-40 gap-1.5 text-sm">
                    <TipHeader type={category} />
                    <TipRow label="Percentage" value={`${formatPercentage(percentage)}%`} />
                    <TipRow label="Value" value={usd(values[category] ?? 0)} />
                  </div>
                )
              }))}
            />
            <TypeRows
              rows={sorted.map(([category, percentage]) => ({
                type: category,
                top: `${formatPercentage(percentage)}%`,
                bottom: usd(values[category] ?? 0),
                bottomClass: 'text-lg font-semibold text-primary-text'
              }))}
            />
          </>
        ) : (
          <p className="py-8 text-center text-secondary-text">No breakdown available for this inventory</p>
        )}
      </div>
      <div className="@5xl:col-span-4">
        <CategoryPieCard
          title={pieTitle}
          data={data}
          rows={(entry) => (
            <>
              <TipRow label="Percentage" value={`${formatPercentage(entry.value)}%`} />
              <TipRow label="Value" value={usd(Number(entry.amount) || 0)} />
            </>
          )}
        />
      </div>
    </div>
  )
}

export function InventoryBreakdown(): React.JSX.Element {
  const [countLowerLevels, setCountLowerLevels] = useTabState<boolean>('inventory.hyperchromeLowerLevels', true)
  const stats = useBreakdownStats(countLowerLevels)
  const [tab, setTab] = useState<'collection' | 'og-owned'>('collection')
  const [unverifiableOpen, setUnverifiableOpen] = useState(false)
  const unverifiableRef = useRef<HTMLDivElement>(null)

  if (!stats.latest?.percentages) {
    return (
      <div className="rounded-lg border border-border-card bg-secondary-bg p-8 text-center">
        <p className="text-secondary-text">No breakdown data available for this inventory.</p>
      </div>
    )
  }

  const viewUnverifiable = (): void => {
    setTab('collection')
    setUnverifiableOpen(true)
    requestAnimationFrame(() => unverifiableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const unverifiableHelper =
    stats.unverifiable.length > 0 ? (
      <>
        Unverifiable: <span className="font-mono font-semibold text-primary-text tabular-nums">{formatCount(stats.unverifiable.length)}</span> assumed owned. Hidden
        from missing list.
        <button type="button" onClick={viewUnverifiable} className="ml-2 text-link underline underline-offset-2 hover:text-link-hover">
          View list
        </button>
      </>
    ) : undefined
  const { overall, og, typeProgress } = stats

  return (
    <div className="space-y-10">
      <div>
        <h4 className="mb-3 text-lg font-semibold text-primary-text">Overview</h4>
        <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-4">
          <OverviewCard label="Total Items" value={formatCount(stats.totalItems)} />
          <OverviewCard label="Total Networth" value={usd(stats.latest.networth ?? 0)} tip="Includes total cash value of all items, including duped items' cash value." />
          <OverviewCard
            label="Inventory Value"
            value={usd(stats.latest.inventory_value ?? 0)}
            tip="Only counts clean items' cash value. Does not include cash value of duped items."
          />
          <OverviewCard label="Cash" value={usd(stats.latest.money ?? 0)} />
        </div>
      </div>

      <div>
        <Tabs
          value={tab}
          onChange={setTab}
          options={[
            { value: 'collection', label: 'Collection Progress' },
            { value: 'og-owned', label: 'OG Owned' }
          ]}
        />
        <div className="mt-6">
          {tab === 'collection' ? (
            <div className="grid grid-cols-1 gap-6 @5xl:grid-cols-12">
              <div className="space-y-4 @5xl:col-span-8">
                <div>
                  <div className="mb-1 flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between">
                    <h4 className="text-lg font-semibold text-primary-text">Collection Progress</h4>
                    <span className="leading-relaxed text-secondary-text">Hyperchromes: {countLowerLevels ? 'lower levels count' : 'count owned levels only'}</span>
                  </div>
                  <p className="mb-1 leading-relaxed text-secondary-text">Completion counts unique items using the Hyperchrome mode selected below.</p>
                  {stats.unobtainable.length > 0 && (
                    <p className="mb-1 leading-relaxed text-secondary-text">{formatCount(stats.unobtainable.length)} unobtainable / legacy items excluded from completion.</p>
                  )}
                </div>
                {overall.total === 0 ? (
                  <p className="py-6 text-center text-secondary-text">No items found.</p>
                ) : (
                  <>
                    {unverifiableHelper && <div className="leading-relaxed text-secondary-text">{unverifiableHelper}</div>}
                    <CategoryProgressBar
                      emptyMessage="No items"
                      entries={typeProgress
                        .filter((entry) => entry.total > 0)
                        .map((entry) => ({
                          key: entry.type,
                          widthPercent: overall.owned > 0 ? (entry.owned / overall.owned) * 100 : 0,
                          color: getCategoryColor(entry.type),
                          tooltip: (
                            <div className="grid min-w-48 gap-1.5 text-sm">
                              <TipHeader type={entry.type} />
                              <TipRow label="Collected" value={fraction(entry.owned, entry.total)} />
                              <TipRow label="Missing" value={fraction(entry.missingCount, entry.total)} />
                              <TipRow label="Completion" value={`${formatPercentage(entry.percentage)}%`} />
                            </div>
                          )
                        }))}
                    />
                    <SummaryCards
                      cards={[
                        { label: 'Unique Collected', value: fraction(overall.owned, overall.total) },
                        { label: 'Unique Missing', value: fraction(overall.missingCount, overall.total) },
                        { label: 'Completion', value: `${formatPercentage(overall.percentage)}%` }
                      ]}
                    />
                    <TypeRows
                      rows={typeProgress.map((entry) => ({
                        type: entry.type,
                        sub: entry.type.toLowerCase() === 'hyperchrome' ? (countLowerLevels ? 'Lower levels included' : 'Owned levels only') : undefined,
                        top: `${formatPercentage(entry.percentage)}%`,
                        bottom: fraction(entry.owned, entry.total)
                      }))}
                    />
                  </>
                )}
              </div>
              <div className="@5xl:col-span-4">
                <CategoryPieCard
                  title="Collected Items by Category"
                  description="Slices represent unique collected items per category."
                  isEmpty={overall.owned === 0}
                  emptyMessage="No collected items."
                  data={typeProgress
                    .filter((entry) => entry.owned > 0)
                    .map((entry) => ({ category: entry.type, value: entry.owned, total: entry.total, missingCount: entry.missingCount, percentage: entry.percentage, fill: getCategoryColor(entry.type) }))}
                  rows={(entry) => (
                    <>
                      <TipRow label="Missing" value={fraction(Number(entry.missingCount), Number(entry.total))} />
                      <TipRow label="Collected" value={fraction(entry.value, Number(entry.total))} />
                      <TipRow label="Completion" value={`${formatPercentage(Number(entry.percentage))}%`} />
                    </>
                  )}
                />
              </div>
              {overall.total > 0 && (
                <div className="space-y-4 @5xl:col-span-12">
                  <fieldset>
                    <legend className="mb-2 text-lg font-semibold text-primary-text">Hyperchrome collection mode</legend>
                    <p className="mb-3 leading-relaxed text-secondary-text">
                      This updates the missing-items list and your collection completion percentage. OG ownership is unchanged.
                    </p>
                    <div className="grid gap-3 @lg:grid-cols-2">
                      {[
                        {
                          value: true,
                          title: 'Count lower levels',
                          text: 'For each color, your highest level counts its lower levels too. Higher levels remain missing.'
                        },
                        {
                          value: false,
                          title: 'Count owned levels only',
                          text: "Each Hyperchrome level counts separately. Owning a higher level doesn't count its lower levels."
                        }
                      ].map((option) => (
                        <label key={option.title} className="flex cursor-pointer items-start gap-2">
                          <input
                            type="radio"
                            name="hyperchrome-mode"
                            checked={countLowerLevels === option.value}
                            onChange={() => setCountLowerLevels(option.value)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-button-info)]"
                          />
                          <span>
                            <span className="block font-medium text-primary-text">{option.title}</span>
                            <span className="block leading-relaxed text-secondary-text">{option.text}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <div role="status" className="mt-4 space-y-1">
                      <p className="font-semibold text-primary-text">
                        {fraction(overall.owned, overall.total)} collected · {formatCount(overall.missingCount)} missing · {formatPercentage(overall.percentage)}% complete
                      </p>
                      <p className="leading-relaxed text-secondary-text">
                        {countLowerLevels
                          ? stats.credited > 0
                            ? `${formatCount(stats.credited)} lower Hyperchrome ${stats.credited === 1 ? 'level' : 'levels'} counted toward completion.`
                            : 'No additional lower Hyperchrome levels to count for this inventory.'
                          : 'Only Hyperchrome levels currently in your inventory count toward completion.'}
                      </p>
                    </div>
                  </fieldset>
                  <SearchableList
                    title="Trackable Missing Items"
                    items={stats.missing}
                    searchPlaceholder="Search missing items..."
                    emptyMessage="You have every item in this filter."
                    noResultsMessage="No missing items match your search."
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
                </div>
              )}
              {stats.unobtainable.length > 0 && (
                <div className="@5xl:col-span-12">
                  <SearchableList
                    title="Unobtainable / Legacy Items"
                    collapsible
                    description="These items can no longer be earned or traded. They don’t count toward completion, even if owned."
                    items={stats.unobtainable}
                    searchPlaceholder="Search legacy items..."
                    emptyMessage="No legacy items found."
                    noResultsMessage="No legacy items match your search."
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 @5xl:grid-cols-12">
              <div className="space-y-4 @5xl:col-span-8">
                <div>
                  <h4 className="text-lg font-semibold text-primary-text">OG Owned</h4>
                  <p className="mt-1 leading-relaxed text-secondary-text">Items currently in this inventory where this player is recorded as the original owner.</p>
                </div>
                <CategoryProgressBar
                  emptyMessage="No items owned"
                  entries={
                    og.ogOwned > 0
                      ? typeProgress
                          .filter((entry) => entry.ogOwned > 0)
                          .map((entry) => ({
                            key: entry.type,
                            widthPercent: (entry.ogOwned / og.ogOwned) * 100,
                            color: getCategoryColor(entry.type),
                            tooltip: (
                              <div className="grid min-w-48 gap-1.5 text-sm">
                                <TipHeader type={entry.type} />
                                <TipRow label="OG Owned" value={fraction(entry.ogOwned, entry.total)} />
                                <TipRow label="Completion" value={`${formatPercentage(entry.total ? (entry.ogOwned / entry.total) * 100 : 0)}%`} />
                              </div>
                            )
                          }))
                      : []
                  }
                />
                <SummaryCards
                  cards={[
                    { label: 'OG Owned', value: fraction(og.ogOwned, og.total) },
                    { label: 'OG Missing', value: fraction(og.ogMissing, og.total) },
                    { label: 'Completion', value: `${formatPercentage(og.percentage)}%` }
                  ]}
                />
                <TypeRows
                  rows={typeProgress.map((entry) => ({
                    type: entry.type,
                    top: `${formatPercentage(entry.total ? (entry.ogOwned / entry.total) * 100 : 0)}%`,
                    bottom: fraction(entry.ogOwned, entry.total)
                  }))}
                />
              </div>
              <div className="@5xl:col-span-4">
                <CategoryPieCard
                  title="OG Items by Category"
                  isEmpty={og.ogOwned === 0}
                  emptyMessage="No OG owned items."
                  data={typeProgress
                    .filter((entry) => entry.ogOwned > 0)
                    .map((entry) => ({
                      category: entry.type,
                      value: entry.ogOwned,
                      total: entry.total,
                      percentage: entry.total ? (entry.ogOwned / entry.total) * 100 : 0,
                      fill: getCategoryColor(entry.type)
                    }))}
                  rows={(entry) => (
                    <>
                      <TipRow label="OG Owned" value={fraction(entry.value, Number(entry.total))} />
                      <TipRow label="Completion" value={`${formatPercentage(Number(entry.percentage))}%`} />
                    </>
                  )}
                />
              </div>
              <div className="@5xl:col-span-12">
                <SearchableList
                  title="Trackable Missing OG Items"
                  items={stats.ogMissing}
                  searchPlaceholder="Search missing OG items..."
                  emptyMessage="This player is the original owner of every item in Jailbreak."
                  noResultsMessage="No items match your search."
                  helper={unverifiableHelper}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <ValueBreakdown
        title="Inventory Breakdown"
        pieTitle="Inventory Value by Category"
        description="Clean item value by category."
        sorted={stats.sortedCategories}
        values={stats.categoryValues}
      />
      {stats.duplicatesValue != null && stats.sortedDuplicates.length > 0 && (
        <ValueBreakdown
          title="Duplicate Inventory Breakdown"
          pieTitle="Duped Value by Category"
          description="Duped item value by category."
          sorted={stats.sortedDuplicates}
          values={stats.duplicateValues}
        />
      )}
    </div>
  )
}
