import { useMemo } from 'react'
import { SidebarHeader } from '@renderer/components/ui/sidebar-header'
import { SearchInput } from '@renderer/components/ui/search-input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { CountryFilterMenu } from '@renderer/components/tracker/FilterMenus'
import { SegmentedFilter, SortToggle, ToggleRow } from '@renderer/components/tracker/SidebarParts'
import { BackgroundAlertsNotice, BellIcon, DesktopAlertsHint } from '@renderer/components/tracker/TrackerAlertsSection'
import { useRobberyTracker } from '@renderer/contexts/RobberyTrackerContext'
import { comboServerIds, ROBBERY_COMBOS, ROBBERY_TYPES } from '@renderer/lib/robberyUtils'
import { cn } from '@renderer/lib/utils'
import { HYPERCHROMES, hyperchromeJarUrl } from '@shared/hyperchrome'
import { RobberyMarkerDisc } from '@renderer/components/robbery/RobberyMarkerIcon'
import { MOVING_ROBBERIES } from '@renderer/components/robbery/mapMarkers'
import { updateTrackerAlerts, useTrackerAlerts } from '@renderer/lib/trackerAlerts'
import type { ServerSizeFilter } from '@renderer/hooks/useRobberyFilters'

const hyperchromeByMarker = new Map<string, string>(
  HYPERCHROMES.flatMap(({ name, markers }) => markers.map((marker) => [marker, name] as const))
)

function FilterRow({
  label,
  icon,
  hyperchrome,
  count,
  selected,
  alerting,
  onToggle,
  onToggleAlert
}: {
  label: string
  icon: React.ReactNode
  hyperchrome?: string
  count: number
  selected: boolean
  alerting?: boolean
  onToggle: () => void
  onToggleAlert?: () => void
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'group flex h-9 items-center gap-1 rounded-lg border pr-1 transition-colors',
        selected ? 'border-button-info bg-button-info/20' : 'border-transparent hover:bg-quaternary-bg'
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={selected}
        aria-label={`${label}, ${count}`}
        className={cn(
          'flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-2 text-left text-sm font-medium',
          selected || count > 0 ? 'text-primary-text' : 'text-tertiary-text'
        )}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {hyperchrome && (
          <img src={hyperchromeJarUrl(hyperchrome)} alt="" draggable={false} className="size-5 object-contain" />
        )}
        <span className="min-w-6 text-right text-secondary-text tabular-nums">{count}</span>
      </button>
      {!onToggleAlert && <span className="w-6 shrink-0" />}
      {onToggleAlert && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggleAlert}
              aria-pressed={alerting}
              aria-label={alerting ? `Stop alerts for ${label}` : `Alert me when ${label} opens`}
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors',
                alerting
                  ? 'bg-button-info/20 text-link'
                  : 'text-quaternary-text opacity-0 group-hover:opacity-100 hover:bg-quaternary-bg hover:text-primary-text focus-visible:opacity-100'
              )}
            >
              <BellIcon className="h-3.5 w-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{alerting ? `Alerts on for ${label}. Click to turn off` : `Alert me when ${label} opens`}</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}

function HyperchromePresets({
  selectedTypes,
  typeCounts,
  onChange
}: {
  selectedTypes: Set<string>
  typeCounts: ReadonlyMap<string, number>
  onChange: (types: readonly string[]) => void
}): React.JSX.Element {
  return (
    <div role="group" aria-label="Filter by hyperchrome">
      <p className="mb-2 px-1 text-sm font-medium text-secondary-text">Hunting a Hyperchrome?</p>
      <div className="grid grid-cols-4 gap-1">
        {HYPERCHROMES.map(({ name, robbery, markers, hsl }) => {
          const isActive = markers.some((marker) => selectedTypes.has(marker))
          const isOnlySelection = selectedTypes.size === markers.length && markers.every((marker) => selectedTypes.has(marker))
          const count = markers.reduce((total, marker) => total + (typeCounts.get(marker) ?? 0), 0)
          return (
            <Tooltip key={name}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-pressed={isActive}
                  aria-label={`${name}, ${robbery}, ${count} available`}
                  onClick={() => onChange(isOnlySelection ? [] : markers)}
                  style={{ '--hyper': hsl } as React.CSSProperties}
                  className={cn(
                    'group flex min-w-0 cursor-pointer flex-col items-center rounded-lg px-1 py-1.5 text-center transition-colors hover:bg-tertiary-bg',
                    isActive && 'bg-tertiary-bg'
                  )}
                >
                  <span
                    className={cn(
                      'relative mb-1.5 flex size-11 items-center justify-center rounded-full border-2 transition-colors',
                      isActive
                        ? 'border-[hsl(var(--hyper))] bg-[hsla(var(--hyper),0.3)]'
                        : 'border-transparent bg-[hsla(var(--hyper),0.12)] group-hover:border-[hsla(var(--hyper),0.6)] group-hover:bg-[hsla(var(--hyper),0.25)]'
                    )}
                  >
                    <img src={hyperchromeJarUrl(name)} alt="" draggable={false} className="size-8 object-contain" />
                    <span className="absolute -right-1 -bottom-1 min-w-6 rounded-full border border-border-card bg-secondary-bg px-1.5 text-xs font-semibold text-primary-text tabular-nums">
                      {count}
                    </span>
                  </span>
                  <span className="text-xs font-medium text-primary-text">{name.replace('Hyper', '')}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent>{robbery}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}

function GroupLabel({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <p className="px-2 text-xs font-medium text-tertiary-text">{children}</p>
}

export function RobberySidebarFilters(): React.JSX.Element {
  const {
    robberies,
    selectedTypes,
    toggleType,
    setTypes,
    clearTypes,
    selectedCombos,
    toggleCombo,
    serverSize,
    setServerSize,
    timeSort,
    setTimeSort,
    searchQuery,
    setSearchQuery,
    selectedCountries,
    toggleCountry,
    clearCountries,
    topCountries,
    hideJoinedServers,
    setHideJoinedServers
  } = useRobberyTracker()
  const { robberyTypes: alertTypes } = useTrackerAlerts()
  const alerting = new Set(alertTypes)

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const robbery of robberies) {
      if (robbery.status !== 1 && robbery.status !== 2) continue
      if (serverSize !== 'all') {
        const playerCount = robbery.server?.players?.length ?? 0
        const matchesSize = serverSize === 'big' ? playerCount >= 9 : playerCount < 9
        if (!matchesSize) continue
      }
      counts.set(robbery.marker_name, (counts.get(robbery.marker_name) ?? 0) + 1)
    }
    return counts
  }, [robberies, serverSize])

  const comboCounts = useMemo(() => {
    const sized = robberies.filter((robbery) => {
      if (serverSize === 'all') return true
      const playerCount = robbery.server?.players?.length ?? 0
      return serverSize === 'big' ? playerCount >= 9 : playerCount < 9
    })
    return new Map(ROBBERY_COMBOS.map((combo) => [combo.id, comboServerIds(sized, combo.types).size]))
  }, [robberies, serverSize])

  const activeCount = selectedTypes.size + selectedCombos.size
  const typeRow = (type: (typeof ROBBERY_TYPES)[number]): React.JSX.Element => (
    <FilterRow
      key={type.markerName}
      label={type.name}
      icon={<RobberyMarkerDisc markerName={type.markerName} name={type.name} />}
      hyperchrome={hyperchromeByMarker.get(type.markerName)}
      count={typeCounts.get(type.markerName) ?? 0}
      selected={selectedTypes.has(type.markerName)}
      alerting={alerting.has(type.markerName)}
      onToggle={() => toggleType(type.markerName)}
      onToggleAlert={() => toggleAlert(type.markerName)}
    />
  )

  const toggleAlert = (markerName: string): void => {
    updateTrackerAlerts({
      robberyTypes: alerting.has(markerName)
        ? alertTypes.filter((t) => t !== markerName)
        : [...alertTypes, markerName]
    })
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <SidebarHeader>
        <SearchInput value={searchQuery} onChange={setSearchQuery} placeholder="Search robberies..." />
      </SidebarHeader>
      <div className="flex flex-col gap-2 p-2">
        <SegmentedFilter label="Server size" value={serverSize} options={SERVER_SIZE_OPTIONS} onChange={setServerSize} />
        <div className="flex gap-2">
          {topCountries.length > 0 && (
            <div className="min-w-0 flex-1">
              <CountryFilterMenu
                countries={topCountries}
                selected={selectedCountries}
                onToggle={toggleCountry}
                onClear={clearCountries}
                showLabel={false}
              />
            </div>
          )}
          <SortToggle
            newest={timeSort === 'newest'}
            onToggle={() => setTimeSort(timeSort === 'newest' ? 'oldest' : 'newest')}
            className={topCountries.length > 0 ? undefined : 'flex-1'}
          />
        </div>
        <ToggleRow label="Hide joined servers" checked={hideJoinedServers} onChange={setHideJoinedServers} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <div className="flex flex-col gap-4">
          <HyperchromePresets selectedTypes={selectedTypes} typeCounts={typeCounts} onChange={setTypes} />
          <div>
            <div className="mb-2 flex h-6 items-center justify-between gap-2 px-1">
              <p className="text-sm font-medium text-secondary-text">
                {activeCount > 0 ? `${activeCount} ${activeCount === 1 ? 'filter' : 'filters'} on` : 'Showing everything'}
              </p>
              {activeCount > 0 ? (
                <button type="button" onClick={clearTypes} className="cursor-pointer text-sm font-medium text-link hover:text-link-hover">
                  Clear Filters
                </button>
              ) : (
                <span className="text-xs text-tertiary-text">
                  {alertTypes.length > 0 ? `${alertTypes.length} alert${alertTypes.length === 1 ? '' : 's'} on` : 'Bell for alerts'}
                </span>
              )}
            </div>
            <div className="flex flex-col gap-3">
              <div role="group" aria-label="Places" className="flex flex-col gap-0.5">
                <GroupLabel>Places</GroupLabel>
                {ROBBERY_TYPES.filter(({ markerName }) => !(markerName in MOVING_ROBBERIES)).map(typeRow)}
              </div>
              <div role="group" aria-label="On the move" className="flex flex-col gap-0.5">
                <GroupLabel>On the move</GroupLabel>
                {ROBBERY_TYPES.filter(({ markerName }) => markerName in MOVING_ROBBERIES).map(typeRow)}
              </div>
              <div role="group" aria-label="Both open in one server" className="flex flex-col gap-0.5">
                <GroupLabel>Both open in one server</GroupLabel>
                {ROBBERY_COMBOS.map((combo) => (
                  <FilterRow
                    key={combo.id}
                    label={combo.label}
                    icon={null}
                    count={comboCounts.get(combo.id) ?? 0}
                    selected={selectedCombos.has(combo.id)}
                    onToggle={() => toggleCombo(combo.id)}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
        <DesktopAlertsHint show={alertTypes.length > 0} />
      </div>
      <BackgroundAlertsNotice />
    </div>
  )
}

const SERVER_SIZE_OPTIONS: readonly { value: ServerSizeFilter; label: string }[] = [
  { value: 'all', label: 'Any' },
  { value: 'small', label: '0-8 players' },
  { value: 'big', label: '9+ players' }
]
