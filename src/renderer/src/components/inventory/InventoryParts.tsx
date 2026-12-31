import { useMemo, useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip as ChartTooltip } from 'recharts'
import { ThemeIcon } from '@renderer/components/ui/theme-icon'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { Button } from '@renderer/components/ui/button'
import { getCategoryColor, getCategoryIcon } from '@renderer/lib/categoryIcons'
import { formatCount, formatPercentage } from '@renderer/lib/inventoryApi'
import { cn } from '@renderer/lib/utils'

export function InfoTip({ children, className }: { children: React.ReactNode; className?: string }): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex cursor-help">
          <ThemeIcon icon="material-symbols:info-outline" className={cn('h-4 w-4 text-secondary-text', className)} />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-62.5">
        {children}
      </TooltipContent>
    </Tooltip>
  )
}

export function CategoryChip({ type, className }: { type: string; className?: string }): React.JSX.Element {
  const color = getCategoryColor(type)
  const Icon = getCategoryIcon(type)
  return (
    <span
      className={cn('inline-flex h-6 w-fit shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs leading-none font-medium text-primary-text', className)}
      style={{ borderColor: color, backgroundColor: `${color}22` }}
    >
      {Icon && <Icon className="h-3 w-3" style={{ color }} />}
      {type}
    </span>
  )
}

export function CategoryDot({ type }: { type: string }): React.JSX.Element {
  const color = getCategoryColor(type)
  const Icon = getCategoryIcon(type)
  return Icon ? <Icon className="h-4 w-4 shrink-0" style={{ color }} /> : <div className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
}

export interface SelectGroup {
  label?: string
  options: readonly { value: string; label: string }[]
}

export function FieldSelect({
  value,
  groups,
  onChange,
  label,
  className
}: {
  value: string
  groups: readonly SelectGroup[]
  onChange: (value: string) => void
  label?: string
  className?: string
}): React.JSX.Element {
  const current = groups.flatMap((group) => group.options).find((option) => option.value === value)?.label ?? value
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-border-card bg-secondary-bg px-3 text-sm text-primary-text transition-colors hover:border-border-focus focus:border-button-info focus:outline-none',
            className
          )}
        >
          <span className="truncate">{current}</span>
          <ThemeIcon icon="heroicons:chevron-down" className="h-4 w-4 shrink-0 text-secondary-text" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 min-w-(--radix-popper-anchor-width) overflow-y-auto">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {groups.map((group, index) => (
            <div key={group.label ?? index}>
              {index > 0 && <DropdownMenuSeparator />}
              {group.label && <DropdownMenuLabel className="text-xs tracking-widest text-secondary-text uppercase">{group.label}</DropdownMenuLabel>}
              {group.options.map((option) => (
                <DropdownMenuRadioItem key={option.value} value={option.value}>
                  {option.label}
                </DropdownMenuRadioItem>
              ))}
            </div>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
  className
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('relative', className)}>
      <ThemeIcon icon="heroicons:magnifying-glass" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary-text" />
      <input
        type="text"
        value={value}
        maxLength={80}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-lg border border-border-card bg-secondary-bg py-2 pr-9 pl-9 text-sm text-primary-text placeholder-secondary-text transition-colors focus:border-button-info focus:outline-none"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-2.5 h-5 w-5 -translate-y-1/2 text-secondary-text hover:text-primary-text"
        >
          <ThemeIcon icon="heroicons:x-mark" className="h-5 w-5" />
        </button>
      )}
    </div>
  )
}

export function FieldLabel({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <span className="mb-2 flex h-6 items-center text-xs font-medium text-secondary-text">{children}</span>
}

export function Pager({ page, count, onChange }: { page: number; count: number; onChange: (page: number) => void }): React.JSX.Element | null {
  if (count <= 1) return null
  return (
    <div className="mt-6 flex items-center justify-center gap-3">
      <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="text-xs text-secondary-text">
        Page {page} of {count}
      </span>
      <Button size="sm" variant="secondary" disabled={page >= count} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </div>
  )
}

export interface BarEntry {
  key: string
  widthPercent: number
  color: string
  tooltip: React.ReactNode
}

export function CategoryProgressBar({ entries, emptyMessage, className }: { entries: BarEntry[]; emptyMessage: string; className?: string }): React.JSX.Element {
  return (
    <div className={cn('flex h-8 w-full overflow-hidden rounded-lg bg-tertiary-bg', className)}>
      {entries.length > 0 ? (
        entries.map((entry) => (
          <Tooltip key={entry.key}>
            <TooltipTrigger asChild>
              <div style={{ width: `${entry.widthPercent}%`, backgroundColor: entry.color }} />
            </TooltipTrigger>
            <TooltipContent side="top">{entry.tooltip}</TooltipContent>
          </Tooltip>
        ))
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <span className="text-sm text-secondary-text">{emptyMessage}</span>
        </div>
      )}
    </div>
  )
}

export function TipRow({ label, value }: { label: string; value: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex w-full items-center justify-between gap-4">
      <span className="text-secondary-text">{label}</span>
      <span className="font-mono font-medium text-primary-text tabular-nums">{value}</span>
    </div>
  )
}

export function TipHeader({ type }: { type: string }): React.JSX.Element {
  return (
    <div className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: getCategoryColor(type) }} />
      <span className="font-medium">{type}</span>
    </div>
  )
}

export interface PieEntry {
  category: string
  value: number
  fill: string
  [key: string]: unknown
}

export function CategoryPieCard({
  title,
  description,
  data,
  isEmpty = false,
  emptyMessage,
  rows
}: {
  title: string
  description?: string
  data: PieEntry[]
  isEmpty?: boolean
  emptyMessage?: string
  rows: (entry: PieEntry) => React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col rounded-xl border border-border-card bg-tertiary-bg/40 p-4">
      <div className="mb-2 text-center text-sm font-semibold text-primary-text">{title}</div>
      {description && <p className="mb-3 text-center text-sm leading-relaxed text-secondary-text">{description}</p>}
      {isEmpty ? (
        <div className="py-10 text-center text-secondary-text">{emptyMessage}</div>
      ) : (
        <div className="my-auto">
          <div className="mx-auto aspect-square w-full max-w-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <ChartTooltip
                  cursor={false}
                  content={({ active, payload }) => {
                    const entry = payload?.[0]?.payload as PieEntry | undefined
                    if (!active || !entry) return null
                    return (
                      <div className="flex min-w-48 flex-col gap-1.5 rounded-lg border border-border-card bg-secondary-bg/95 px-3 py-2 text-sm text-primary-text shadow-lg backdrop-blur">
                        <TipHeader type={entry.category} />
                        {rows(entry)}
                      </div>
                    )
                  }}
                />
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="category"
                  innerRadius="58%"
                  outerRadius="88%"
                  strokeWidth={2}
                  stroke="var(--color-secondary-bg)"
                  isAnimationActive={false}
                >
                  {data.map((entry) => (
                    <Cell key={entry.category} fill={entry.fill} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {data.map((entry) => (
              <div key={entry.category} className="flex items-center gap-2 text-sm">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: entry.fill }} />
                <span className="text-primary-text">{entry.category}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export interface ListEntry {
  id: number
  name: string
  type: string
}

const TYPE_ORDER = ['Vehicle', 'HyperChrome', 'Rim', 'Texture', 'Spoiler', 'Tire Style', 'Tire Sticker', 'Horn', 'Body Color', 'Drift', 'Weapon Skin', 'Furniture']
export const TYPE_RANK = new Map(TYPE_ORDER.map((type, index) => [type.toLowerCase(), index]))
export const typeRank = (type: string): number => TYPE_RANK.get(type.toLowerCase()) ?? 999
export const byTypeThenName = (a: ListEntry, b: ListEntry): number =>
  typeRank(a.type) - typeRank(b.type) || a.type.localeCompare(b.type) || a.name.localeCompare(b.name)

const PAGE = 50

export function SearchableList({
  title,
  description,
  items,
  searchPlaceholder,
  emptyMessage,
  noResultsMessage,
  helper,
  collapsible = false,
  open,
  onOpenChange,
  sectionRef
}: {
  title: string
  description?: string
  items: ListEntry[]
  searchPlaceholder: string
  emptyMessage: string
  noResultsMessage: string
  helper?: React.ReactNode
  collapsible?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  sectionRef?: React.Ref<HTMLDivElement>
}): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [localOpen, setLocalOpen] = useState(false)
  const isOpen = open ?? localOpen
  const types = useMemo(() => [...new Set(items.map((item) => item.type))].sort((a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b)), [items])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(
      (item) => (type === 'all' || item.type.toLowerCase() === type.toLowerCase()) && (!q || item.name.toLowerCase().includes(q) || item.type.toLowerCase().includes(q))
    )
  }, [items, query, type])
  const pages = Math.ceil(filtered.length / PAGE)
  const current = Math.min(page, Math.max(1, pages))
  const offset = (current - 1) * PAGE
  const shown = filtered.slice(offset, offset + PAGE)

  const header = (
    <>
      <span className="mb-2 block text-lg font-semibold text-primary-text">
        {title} ({formatCount(items.length)})
      </span>
      {description && <span className="mb-2 block text-sm leading-relaxed text-secondary-text">{description}</span>}
      {helper && <div className="mb-2 text-sm leading-relaxed text-secondary-text">{helper}</div>}
    </>
  )

  const content = (
    <>
      <div className="mb-2">
        <div className="flex w-full flex-col gap-3 @lg:flex-row">
          <SearchField
            value={query}
            onChange={(value) => {
              setQuery(value)
              setPage(1)
            }}
            placeholder={searchPlaceholder}
            className="w-full @lg:w-2/3"
          />
          <FieldSelect
            value={type}
            groups={[{ options: [{ value: 'all', label: 'All types' }, ...types.map((t) => ({ value: t, label: t }))] }]}
            onChange={(value) => {
              setType(value)
              setPage(1)
            }}
            className="w-full @lg:w-1/3"
          />
        </div>
        {(query.trim() || type !== 'all') && (
          <div className="mt-1 text-sm text-secondary-text">
            Showing {formatCount(filtered.length)} of {formatCount(items.length)}
          </div>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-secondary-text">{emptyMessage}</p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-secondary-text">{noResultsMessage}</p>
      ) : (
        <>
          <div className="max-h-65 overflow-auto pr-1 text-sm">
            <ol className="divide-y divide-border-card/60">
              {shown.map((item, index) => (
                <li key={item.id} className="flex items-center gap-3 py-2">
                  <span className="w-10 shrink-0 text-right font-mono text-sm font-medium text-secondary-text tabular-nums">{offset + index + 1}.</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-primary-text">{item.name}</span>
                  <CategoryChip type={item.type} className="h-7 text-sm" />
                </li>
              ))}
            </ol>
          </div>
          {pages > 1 && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-secondary-text">
              <span>
                Showing {formatCount(offset + 1)}–{formatCount(offset + shown.length)} of {formatCount(filtered.length)}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                  Previous
                </Button>
                <span>
                  {current} / {pages}
                </span>
                <Button size="sm" variant="secondary" disabled={current >= pages} onClick={() => setPage(current + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  )

  if (!collapsible) {
    return (
      <div ref={sectionRef} className="rounded-lg border border-border-card bg-tertiary-bg p-3">
        {header}
        {content}
      </div>
    )
  }
  return (
    <div ref={sectionRef} className="rounded-lg border border-border-card bg-tertiary-bg p-3">
      <button
        type="button"
        onClick={() => (onOpenChange ?? setLocalOpen)(!isOpen)}
        className="flex w-full items-start justify-between gap-3 text-left"
      >
        <div className="min-w-0">{header}</div>
        <span className="flex shrink-0 items-center gap-1 text-sm text-link">
          {isOpen ? 'Hide items' : 'Show items'}
          <ThemeIcon icon="heroicons:chevron-down" className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-180')} />
        </span>
      </button>
      {isOpen && <div className="mt-2">{content}</div>}
    </div>
  )
}

export { formatCount, formatPercentage }
