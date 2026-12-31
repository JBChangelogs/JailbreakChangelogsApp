import { useEffect, useMemo, useState } from 'react'
import { useCalculator } from '@renderer/contexts/CalculatorContext'
import { useCurrentUser } from '@renderer/hooks/useCurrentUser'
import { useItems } from '@renderer/hooks/useItems'
import { formatFullValue, getItemImagePath, handleImageError } from '@renderer/lib/itemValueUtils'
import { robloxInventoryApi, type UserInventoryItem } from '@renderer/lib/robloxInventoryApi'
import { inventoryCandidates, suggestBalancing, type Suggestion } from '@renderer/lib/tradeSuggestions'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

const CACHE_MS = 5 * 60 * 1000
let cached: { robloxId: string; at: number; items: UserInventoryItem[] } | null = null

const format = (n: number): string => formatFullValue(String(Math.round(Math.abs(n))))

function useInventory(robloxId: string | null, wanted: boolean): UserInventoryItem[] | null | 'error' {
  const fresh = cached && cached.robloxId === robloxId && Date.now() - cached.at < CACHE_MS ? cached.items : null
  const [inventory, setInventory] = useState<UserInventoryItem[] | null | 'error'>(fresh)
  useEffect(() => {
    if (!robloxId || !wanted || fresh) return
    let live = true
    robloxInventoryApi
      .fetchUserInventory(robloxId)
      .then((res) => {
        cached = { robloxId, at: Date.now(), items: res.items }
        if (live) setInventory(res.items)
      })
      .catch(() => live && setInventory('error'))
    return () => {
      live = false
    }
  }, [robloxId, wanted, fresh])
  return fresh ?? inventory
}

function Outcome({ diff, gap }: { diff: number; gap: number }): React.JSX.Element {
  const overpay = diff > 0
  const even = !overpay && -diff <= gap * 0.02
  const badge = (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
        overpay
          ? 'border-status-warning/40 bg-status-warning/10 text-status-warning'
          : even
            ? 'border-status-success/40 bg-status-success/10 text-status-success'
            : 'border-border-card bg-tertiary-bg text-secondary-text'
      }`}
    >
      {overpay && (
        <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        </svg>
      )}
      {overpay ? `Overpays ${format(diff)}` : even ? 'Evens it out' : `${format(diff)} short`}
    </span>
  )
  if (!overpay) return badge
  return (
    <Tooltip>
      <TooltipTrigger asChild>{badge}</TooltipTrigger>
      <TooltipContent className="max-w-56">You'd give {format(diff)} more than you receive.</TooltipContent>
    </Tooltip>
  )
}

function SuggestionRow({ suggestion, gap, onAdd }: { suggestion: Suggestion; gap: number; onAdd: () => void }): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onAdd}
      className="group flex w-full items-center gap-3 rounded-lg border border-border-card bg-tertiary-bg p-2 text-left transition-colors hover:border-button-info/50 hover:bg-quaternary-bg/60"
    >
      <div className="flex shrink-0 -space-x-3">
        {suggestion.picks.map((pick, i) => (
          <img
            key={i}
            src={getItemImagePath(pick.item.type, pick.item.name)}
            alt=""
            loading="lazy"
            onError={handleImageError}
            className="h-10 w-16 rounded-md border border-border-card bg-secondary-bg object-cover"
          />
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-primary-text">
          {suggestion.picks.map((pick) => pick.item.name).join(' + ')}
        </p>
        <p className="truncate text-xs text-secondary-text tabular-nums">
          {suggestion.picks
            .map((pick) => [pick.duped && 'Duped', pick.og && 'OG', pick.item.type].filter(Boolean).join(' '))
            .join(' · ')}{' '}
          · {format(suggestion.total)}
        </p>
      </div>
      <Outcome diff={suggestion.diff} gap={gap} />
      <span className="shrink-0 rounded-md bg-quaternary-bg px-2.5 py-1 text-xs font-semibold text-secondary-text transition-colors group-hover:bg-button-info group-hover:text-form-button-text group-focus-visible:bg-button-info group-focus-visible:text-form-button-text">
        Add
      </span>
    </button>
  )
}

export function InventorySuggestions(): React.JSX.Element | null {
  const { composer, offeringTotal, requestingTotal } = useCalculator()
  const { items } = useItems()
  const { user } = useCurrentUser()
  const robloxId = user?.roblox?.roblox_id ? String(user.roblox.roblox_id) : null
  const gap = requestingTotal - offeringTotal
  const wanted = gap > 0 && composer.requesting.length > 0
  const inventory = useInventory(robloxId, wanted)

  const suggestions = useMemo(
    () =>
      Array.isArray(inventory) && wanted ? suggestBalancing(inventoryCandidates(inventory, items, composer.offering), gap) : [],
    [inventory, wanted, items, composer.offering, gap]
  )

  if (!robloxId || !wanted) return null

  return (
    <section className="rounded-lg border border-border-card bg-secondary-bg p-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-primary-text">Balance it from your inventory</h3>
        <span className="shrink-0 text-xs text-secondary-text tabular-nums">{format(gap)} to even out</span>
      </div>
      {inventory === null ? (
        <div className="space-y-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-tertiary-bg" />
          ))}
        </div>
      ) : inventory === 'error' ? (
        <p className="text-xs text-secondary-text">Couldn't load your inventory.</p>
      ) : suggestions.length === 0 ? (
        <p className="text-xs text-secondary-text">Nothing in your inventory fits this gap.</p>
      ) : (
        <div className="space-y-2">
          {suggestions.map((suggestion) => (
            <SuggestionRow
              key={suggestion.picks.map((p) => `${p.item.id}:${p.duped}:${p.og}`).join('+')}
              suggestion={suggestion}
              gap={gap}
              onAdd={() => suggestion.picks.forEach((p) => composer.addItem('offering', p.item, p.duped, p.og))}
            />
          ))}
        </div>
      )}
    </section>
  )
}
