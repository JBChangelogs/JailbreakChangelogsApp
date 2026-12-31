import { Switch } from '@renderer/components/ui/switch'
import { cn } from '@renderer/lib/utils'

export function SegmentedFilter<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className="flex h-10 gap-1 rounded-xl border border-border-card bg-secondary-bg p-1">
      {options.map((option, index) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex-auto cursor-pointer rounded-lg px-2 text-xs font-semibold whitespace-nowrap transition-colors',
              active
                ? index === 0
                  ? 'bg-quaternary-bg text-primary-text'
                  : 'bg-button-info text-form-button-text'
                : 'text-secondary-text hover:bg-tertiary-bg hover:text-primary-text'
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function SortToggle({
  newest,
  onToggle,
  className
}: {
  newest: boolean
  onToggle: () => void
  className?: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`Sorted by logged time, ${newest ? 'newest' : 'oldest'} first. Click to flip.`}
      className={cn(
        'flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-card bg-secondary-bg px-3 text-sm font-medium text-primary-text transition-colors hover:border-border-focus',
        className
      )}
    >
      <svg className="h-4 w-4 text-secondary-text" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d={newest ? 'M3 5h12M3 10h9M3 15h6M17 8v12m0 0-3-3m3 3 3-3' : 'M3 5h6M3 10h9M3 15h12M17 20V8m0 0-3 3m3-3 3 3'} />
      </svg>
      {newest ? 'Newest' : 'Oldest'}
    </button>
  )
}

export function ToggleRow({
  label,
  checked,
  onChange
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}): React.JSX.Element {
  return (
    <label className="flex h-9 cursor-pointer items-center justify-between gap-3 rounded-lg px-2 transition-colors hover:bg-quaternary-bg">
      <span className="text-sm font-medium text-primary-text">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

export function SectionHeader({
  label,
  hint,
  onClear
}: {
  label: string
  hint?: React.ReactNode
  onClear?: () => void
}): React.JSX.Element {
  return (
    <div className="mb-1.5 flex h-4 items-center justify-between gap-2 px-1">
      <span className="text-[11px] font-bold text-quaternary-text">{label}</span>
      <span className="flex items-center gap-2">
        {hint && <span className="text-[10px] text-tertiary-text">{hint}</span>}
        {onClear && (
          <button type="button" onClick={onClear} className="text-[10px] font-semibold text-link hover:text-link-hover">
            Clear
          </button>
        )}
      </span>
    </div>
  )
}

export const NAV_ROW = 'group flex h-9 w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 text-left text-sm font-medium transition-colors disabled:cursor-default disabled:opacity-50'
export const NAV_ON = 'bg-button-info/12 text-primary-text'
export const NAV_OFF = 'text-secondary-text hover:bg-quaternary-bg hover:text-primary-text'

export function NavCount({ value, title, accent = false }: { value: string; title?: string; accent?: boolean }): React.JSX.Element {
  return (
    <span
      title={title}
      className={
        accent
          ? 'min-w-5 shrink-0 rounded-full bg-button-info px-1.5 py-px text-center text-[11px] font-semibold text-white tabular-nums'
          : 'min-w-5 shrink-0 rounded-md bg-tertiary-bg px-1.5 py-px text-center text-[11px] font-medium text-tertiary-text tabular-nums transition-colors group-hover:text-secondary-text group-data-[on=true]:bg-button-info/15 group-data-[on=true]:text-link'
      }
    >
      {value}
    </span>
  )
}
