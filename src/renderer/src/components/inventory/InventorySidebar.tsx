import { useMemo } from 'react'
import { SidebarHeader } from '@renderer/components/ui/sidebar-header'
import { Button } from '@renderer/components/ui/button'
import { ChartBarIcon, ChartPieIcon, DuplicateIcon, GridIcon, ReplyIcon } from '@renderer/components/ui/inline-icons'
import { NAV_OFF, NAV_ON, NAV_ROW, NavCount } from '@renderer/components/tracker/SidebarParts'
import { RobloxAvatar } from '@renderer/components/dupefinder/RobloxAvatar'
import { DupeSearchBar } from '@renderer/components/dupefinder/DupeSearchBar'
import { SectionHeader } from '@renderer/components/tracker/SidebarParts'
import { userDisplay, userHandle, VerifiedIcon } from '@renderer/lib/dupeDisplay'
import { copyKey, formatCompact, relativeTime, toSeconds } from '@renderer/lib/inventoryApi'
import { cn } from '@renderer/lib/utils'
import { scanButtonLabel } from './InventoryProfile'
import { useInventory, type InventoryTab } from './InventoryContext'

const NAV: { value: InventoryTab; label: string; icon: (props: { className?: string }) => React.JSX.Element }[] = [
  { value: 'items', label: 'Inventory Items', icon: GridIcon },
  { value: 'breakdown', label: 'Inventory Breakdown', icon: ChartPieIcon },
  { value: 'copies', label: 'Multiple Copies', icon: DuplicateIcon },
  { value: 'graphs', label: 'Graphs', icon: ChartBarIcon },
  { value: 'comments', label: 'Comments', icon: ReplyIcon }
]

export function InventorySidebar(): React.JSX.Element {
  const { lookup, data, networth, profiles, ownRobloxId, isOwn, search, tab, setTab, recent, clearRecent, scan, startScan } = useInventory()
  const userId = data?.user_id ?? null
  const user = userId ? profiles[userId] : undefined
  const busy = scan.status === 'scanning' || scan.status === 'connecting'

  const hints = useMemo((): Partial<Record<InventoryTab, [string, string]>> => {
    if (!data) return {}
    const counts = new Map<string, number>()
    for (const item of [...data.data, ...data.duplicates]) counts.set(copyKey(item), (counts.get(copyKey(item)) ?? 0) + 1)
    const copies = [...counts.values()].filter((count) => count > 1).length
    const categories = Object.keys(networth[0]?.percentages ?? {}).length
    return {
      items: [(data.item_count + data.dupe_count).toLocaleString(), 'items'],
      breakdown: categories ? [String(categories), 'item types'] : undefined,
      copies: copies ? [copies.toLocaleString(), 'items with copies'] : undefined,
      graphs: networth.length ? [networth.length.toLocaleString(), 'scans'] : undefined
    }
  }, [data, networth])

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <SidebarHeader>
        <DupeSearchBar onSearch={search} loading={lookup.status === 'loading'} placeholder="Username or ID" suggestDupeOwners={false} />
      </SidebarHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2">
        {ownRobloxId && !isOwn && (
          <Button size="sm" variant="secondary" className="w-full" onClick={() => search(ownRobloxId)}>
            View my inventory
          </Button>
        )}

        {userId && (
          <div className="rounded-2xl border border-border-card bg-tertiary-bg p-3">
            <div className="flex items-center gap-3">
              <RobloxAvatar userId={userId} label={userDisplay(user, userId)} className="h-11 w-11 border border-border-card" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 truncate text-sm font-bold text-primary-text">
                  {userDisplay(user, userId)}
                  {user?.hasVerifiedBadge && <VerifiedIcon className="h-3.5 w-3.5 shrink-0 text-button-info" />}
                </p>
                <p className="truncate text-xs text-secondary-text">@{userHandle(user, userId)}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-2 gap-y-2 border-t border-border-card pt-3">
              {[
                { label: 'Networth', value: networth[0] ? `$${formatCompact(networth[0].networth)}` : '—' },
                { label: 'Money', value: data?.money != null ? `$${formatCompact(data.money)}` : '—' }
              ].map((stat) => (
                <div key={stat.label} className="min-w-0">
                  <p className="text-[10px] text-secondary-text">{stat.label}</p>
                  <p className="truncate text-base font-bold text-primary-text">{stat.value}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <nav>
          <SectionHeader label="Sections" />
          <div className="space-y-0.5">
            {NAV.map((item) => (
              <button
                key={item.value}
                type="button"
                data-on={!!data && tab === item.value}
                disabled={!data}
                onClick={() => setTab(item.value)}
                className={cn(NAV_ROW, data && tab === item.value ? NAV_ON : NAV_OFF)}
              >
                <item.icon className="h-[18px] w-[18px] shrink-0 text-tertiary-text transition-colors group-hover:text-secondary-text group-data-[on=true]:text-link" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {hints[item.value] && <NavCount value={hints[item.value]![0]} title={`${hints[item.value]![0]} ${hints[item.value]![1]}`} />}
              </button>
            ))}
          </div>
        </nav>

        <div className="flex flex-1 flex-col">
          <SectionHeader label="Recent lookups" onClear={recent.length ? clearRecent : undefined} />
          {recent.length === 0 ? (
            <p className="px-1 text-xs text-tertiary-text">Inventories you look up show here.</p>
          ) : (
            <div className="space-y-0.5">
              {recent.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => search(id)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-quaternary-bg',
                    id === userId && 'bg-quaternary-bg/60'
                  )}
                >
                  <RobloxAvatar userId={id} label={userDisplay(profiles[id], id)} className="h-7 w-7" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-primary-text">{userDisplay(profiles[id], id)}</span>
                    <span className="block truncate text-[11px] text-tertiary-text">{id === ownRobloxId ? 'You' : `@${userHandle(profiles[id], id)}`}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {data && (
        <div className="shrink-0 border-t border-border-primary p-2">
          {isOwn ? (
            <>
              <Button size="sm" className="w-full" disabled={busy} variant={scan.status === 'completed' ? 'success' : 'default'} onClick={startScan}>
                {scan.status === 'connecting'
                  ? 'Connecting...'
                  : scan.status === 'scanning'
                    ? scan.progress !== undefined
                      ? `Scanning... ${scan.progress}%`
                      : scanButtonLabel(scan)
                    : scan.status === 'completed'
                      ? 'Scan Complete'
                      : scan.status === 'error'
                        ? 'Retry Scan'
                        : 'Scan Inventory'}
              </Button>
              {scan.status === 'scanning' && scan.progress !== undefined && (
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-quaternary-bg">
                  <div className="h-full rounded-full bg-button-info transition-all duration-300" style={{ width: `${scan.progress}%` }} />
                </div>
              )}
              {scan.status === 'error' && scan.error && <p className="mt-2 px-1 text-[11px] break-words text-button-danger">{scan.error}</p>}
            </>
          ) : null}
          <p className={cn('px-1 text-[11px] text-tertiary-text', isOwn && 'mt-2')}>Last scanned {relativeTime(toSeconds(data.updated_at))}</p>
        </div>
      )}
    </div>
  )
}
