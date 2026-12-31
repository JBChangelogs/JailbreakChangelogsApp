import { useEffect, useMemo, useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { ThemeIcon } from '@renderer/components/ui/theme-icon'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { RobloxAvatar } from '@renderer/components/dupefinder/RobloxAvatar'
import { VerifiedIcon } from '@renderer/lib/dupeDisplay'
import { showToast } from '@renderer/lib/toast'
import {
  GAMEPASSES,
  GAMEPASS_ORDER,
  cleanValue,
  dupedValue,
  formatDate,
  formatScanQueueWait,
  gamepassImage,
  inventoryApi,
  isSeasonal,
  relativeTime,
  toSeconds,
  type ScanEntry
} from '@renderer/lib/inventoryApi'
import { cn } from '@renderer/lib/utils'
import { InfoTip } from './InventoryParts'
import { MAX_VALUE_RANGE, useInventory, type InventoryFilters, type ScanState } from './InventoryContext'

const WEBSITE = 'https://jailbreakchangelogs.com'
const open = (url: string): void => void window.api.openExternal(url)

const shortNumber = (num: number): string => {
  const cut = (divisor: number, suffix: string): string => {
    const value = Math.floor(num / (divisor / 10)) / 10
    return (value % 1 === 0 ? value.toFixed(0) : value.toFixed(1)) + suffix
  }
  if (num >= 1e9) return cut(1e9, 'B')
  if (num >= 1e6) return cut(1e6, 'M')
  if (num >= 1e4) return cut(1e3, 'K')
  return num.toLocaleString('en-US')
}

const shortMoney = (money: number): string => {
  if (money >= 1000) {
    const divisor = money >= 1e9 ? 1e9 : money >= 1e6 ? 1e6 : 1e3
    const suffix = money >= 1e9 ? 'B' : money >= 1e6 ? 'M' : 'K'
    const value = Math.floor(money / (divisor / 10)) / 10
    return `$${value % 1 === 0 ? value.toFixed(0) : value.toFixed(1)}${suffix}`
  }
  return `$${money.toLocaleString('en-US')}`
}

const rangeActive = ([min, max]: [number, number]): boolean => min > 0 || max < MAX_VALUE_RANGE

export function filterLabelOf(filters: InventoryFilters): string {
  const label = [
    filters.original && 'OG',
    filters.nonOriginal && 'Non-OG',
    filters.limited && 'Limited',
    filters.seasonal && 'Seasonal',
    filters.excludeObtainables && 'Limited or Seasonal'
  ]
    .filter(Boolean)
    .join(' + ')
  return rangeActive(filters.range) ? `Filtered ${label}`.trim() : label
}

export const networthIncludesMoney = (filters: InventoryFilters): boolean => !filterLabelOf(filters) || (filters.nonOriginal && !rangeActive(filters.range))

function ChipLink({ onClick, icon, children }: { onClick: () => void; icon: React.ReactNode; children: React.ReactNode }): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border-card bg-quaternary-bg px-2.5 py-1.5 text-xs font-medium text-primary-text transition-colors hover:bg-quaternary-bg/80"
    >
      {icon}
      {children}
    </button>
  )
}

function Spinner(): React.JSX.Element {
  return <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
}

function scanButtonLabel(scan: ScanState): string {
  if (scan.phase === 'queued' && scan.queuePosition !== undefined) return `Processing... (#${scan.queuePosition.toLocaleString()} in queue)`
  if (scan.phase === 'bot_joined') return 'Scanning...'
  if (scan.phase === 'retrying') return 'Retrying...'
  if (scan.phase === 'queued' || scan.phase === 'requested') return 'Processing...'
  return scan.message || 'Processing...'
}

function useQueue(userId: string): {
  queue: { position: number; delay: number } | null
  loading: boolean
  checked: boolean
  failed: boolean
  refresh: () => void
} {
  const [state, setState] = useState<{ queue: { position: number; delay: number } | null; loading: boolean; checked: boolean; failed: boolean }>({
    queue: null,
    loading: false,
    checked: false,
    failed: false
  })
  const refresh = (): void => {
    setState((prev) => ({ ...prev, loading: true, checked: true }))
    inventoryApi
      .queuePosition(userId)
      .then((queue) => setState({ queue, loading: false, checked: true, failed: false }))
      .catch(() => setState({ queue: null, loading: false, checked: true, failed: true }))
  }
  useEffect(refresh, [userId])
  return { ...state, refresh }
}

function ProfileSection({ queue }: { queue: ReturnType<typeof useQueue> }): React.JSX.Element {
  const { data, profiles, discord, isOwn, ownRobloxId, scan, startScan, search } = useInventory()
  const userId = data!.user_id
  const profile = profiles[userId]
  const busy = scan.status === 'scanning' || scan.status === 'connecting'

  return (
    <div className="mb-6 flex flex-col gap-4 rounded-lg border border-border-card bg-tertiary-bg p-4 @4xl:flex-row @4xl:items-start @4xl:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <RobloxAvatar userId={userId} label={profile?.name} className="h-16 w-16 bg-quaternary-bg" />
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-lg font-bold break-words text-primary-text">
            {profile?.displayName || profile?.name || userId}
            {profile?.hasVerifiedBadge && <VerifiedIcon className="h-4 w-4 shrink-0 text-[#3897f0]" />}
          </h3>
          <p className="text-sm break-words text-primary-text opacity-75">@{profile?.name || userId}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {discord && (
              <ChipLink onClick={() => open(`https://discord.com/users/${discord.id}`)} icon={<ThemeIcon icon="ic:baseline-discord" className="h-3.5 w-3.5" />}>
                Discord
              </ChipLink>
            )}
            <ChipLink
              onClick={() => open(`https://www.roblox.com/users/${userId}/profile`)}
              icon={<ThemeIcon icon="simple-icons:roblox" className="h-3.5 w-3.5" />}
            >
              Roblox
            </ChipLink>
            {discord && (
              <ChipLink
                onClick={() => open(`${WEBSITE}/users/${discord.id}`)}
                icon={
                  <img
                    src="https://assets.jailbreakchangelogs.com/assets/logos/JBCL_Short_Transparent.webp"
                    alt=""
                    className="h-3.5 w-3.5"
                    draggable={false}
                  />
                }
              >
                Website
              </ChipLink>
            )}
          </div>
        </div>
      </div>

      {isOwn ? (
        <div className="space-y-3 @4xl:w-80 @4xl:shrink-0">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:justify-end">
            <Button onClick={startScan} disabled={busy} variant={scan.status === 'completed' ? 'success' : 'default'} className="gap-2">
              {scan.status === 'connecting' ? (
                <>
                  <Spinner />
                  Connecting...
                </>
              ) : scan.status === 'scanning' ? (
                <>
                  <Spinner />
                  {scanButtonLabel(scan)}
                </>
              ) : scan.status === 'completed' ? (
                <>
                  <ThemeIcon icon="heroicons:check-circle" className="h-4 w-4" />
                  Scan Complete
                </>
              ) : scan.status === 'error' ? (
                <>
                  <ThemeIcon icon="heroicons:exclamation-circle" className="h-4 w-4" />
                  Retry Scan
                </>
              ) : (
                <>
                  <ThemeIcon icon="heroicons:check-circle" className="h-4 w-4" />
                  Scan Inventory
                </>
              )}
            </Button>
          </div>
          {scan.progress !== undefined && scan.status === 'scanning' && (
            <div className="mt-2">
              <div className="mb-1 flex justify-between text-xs text-secondary-text">
                <span>Progress</span>
                <span>{scan.progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-quaternary-bg">
                <div className="h-2 rounded-full bg-button-info transition-all duration-300" style={{ width: `${scan.progress}%` }} />
              </div>
            </div>
          )}
          {(scan.status === 'completed' || scan.status === 'error') &&
            (scan.status === 'error' && scan.error ? (
              <div className="mt-2 flex w-full items-start justify-center gap-1.5 text-center">
                <ThemeIcon icon="heroicons:exclamation-triangle" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-button-danger" />
                <p className="min-w-0 flex-1 text-xs break-words text-button-danger">
                  <span className="font-medium">{scan.error}</span>
                </p>
              </div>
            ) : (
              <div className="mt-2 flex w-full flex-wrap items-center justify-center gap-2">
                <p className="min-w-0 flex-1 text-xs break-words text-secondary-text">
                  {queue.loading ? (
                    'Checking queue position...'
                  ) : queue.queue ? (
                    <span className="font-medium text-primary-text">Queue Position: #{queue.queue.position.toLocaleString()}</span>
                  ) : scan.queuePosition !== undefined ? (
                    <span className="font-medium text-primary-text">Queue Position: #{scan.queuePosition.toLocaleString()}</span>
                  ) : (
                    'Not in scan queue'
                  )}
                </p>
                <button
                  type="button"
                  onClick={queue.refresh}
                  disabled={queue.loading}
                  className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-link hover:underline disabled:opacity-50"
                >
                  {queue.loading ? <Spinner /> : <ThemeIcon icon="material-symbols:refresh" className="h-4 w-4" />}
                  Check queue position
                </button>
              </div>
            ))}
        </div>
      ) : (
        <div className="@4xl:max-w-sm @4xl:shrink-0">
          <div className="flex items-start gap-3">
            <ThemeIcon icon="heroicons:information-circle" className="mt-0.5 h-5 w-5 shrink-0 text-link" />
            <div className="min-w-0 flex-1">
              <h4 className="mb-1 text-sm font-medium text-primary-text">Want on-demand scans?</h4>
              <p className="mb-3 text-sm text-secondary-text">
                {ownRobloxId
                  ? 'You can request instant inventory scans anytime from your own inventory page.'
                  : 'Connect your Roblox account to request instant inventory scans anytime.'}
              </p>
              {ownRobloxId ? (
                <Button size="sm" onClick={() => search(ownRobloxId)}>
                  View My Inventory
                </Button>
              ) : (
                <Button size="sm" onClick={() => open(`${WEBSITE}/settings`)}>
                  Connect Roblox Account
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, tip }: { label: string; value: string; tip: string }): React.JSX.Element {
  return (
    <div className="text-center">
      <p className="text-sm text-secondary-text">{label}</p>
      <Tooltip>
        <TooltipTrigger asChild>
          <p className="cursor-help text-2xl font-bold text-primary-text">{value}</p>
        </TooltipTrigger>
        <TooltipContent side="top">{tip}</TooltipContent>
      </Tooltip>
    </div>
  )
}

function ValueCard({ label, info, value, tip, className }: { label: string; info: string; value: number; tip: string; className?: string }): React.JSX.Element {
  return (
    <div className={cn('rounded-lg border border-border-card bg-tertiary-bg p-4 text-center', className)}>
      <div className="mb-2 flex items-center justify-center gap-1.5 text-sm text-secondary-text">
        <span>{label}</span>
        <InfoTip>{info}</InfoTip>
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="cursor-help text-2xl font-bold text-primary-text">{shortMoney(value)}</div>
        </TooltipTrigger>
        <TooltipContent side="top">
          {tip}: ${value.toLocaleString('en-US')}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

function ScanHistoryDialog({ open: isOpen, onOpenChange, userId }: { open: boolean; onOpenChange: (open: boolean) => void; userId: string }): React.JSX.Element {
  const [scans, setScans] = useState<ScanEntry[] | null>(null)
  const [order, setOrder] = useState<'desc' | 'asc'>('desc')
  useEffect(() => {
    if (!isOpen) return
    setScans(null)
    inventoryApi.scans(userId).then(setScans)
  }, [isOpen, userId])
  const sorted = useMemo(
    () => [...(scans ?? [])].sort((a, b) => (order === 'desc' ? b.created_at - a.created_at : a.created_at - b.created_at)),
    [scans, order]
  )
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Scan History</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto px-5 pb-5">
          {scans === null ? (
            <p className="py-6 text-center text-sm text-secondary-text">Loading...</p>
          ) : scans.length === 0 ? (
            <p className="py-6 text-center text-sm text-secondary-text">No scan history found for this user.</p>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-sm text-secondary-text">
                  {scans.length.toLocaleString()} scan{scans.length === 1 ? '' : 's'}
                </span>
                <Button size="sm" variant="secondary" onClick={() => setOrder(order === 'desc' ? 'asc' : 'desc')}>
                  <ThemeIcon icon={order === 'desc' ? 'heroicons:bars-arrow-down' : 'heroicons:bars-arrow-up'} className="h-4 w-4" />
                  {order === 'desc' ? 'Newest First' : 'Oldest First'}
                </Button>
              </div>
              {scans.length >= 1000 && (
                <p className="mb-3 rounded-lg border border-button-info bg-button-info/10 p-2 text-xs text-primary-text">Showing the latest 1,000 scans.</p>
              )}
              <div className="space-y-2">
                {sorted.map((scan) => {
                  const number = order === 'desc' ? scans.length - sorted.indexOf(scan) : sorted.indexOf(scan) + 1
                  return (
                    <div key={scan.scan_id} className="flex items-center justify-between gap-3 rounded-lg border border-border-card bg-tertiary-bg p-3 text-sm">
                      <span className="font-medium text-primary-text">Scan #{number.toLocaleString()}</span>
                      <span className="text-right text-secondary-text">
                        {formatDate(scan.created_at)}
                        <span className="ml-1 text-xs">({relativeTime(toSeconds(scan.created_at))})</span>
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function StatsSection({ queue }: { queue: ReturnType<typeof useQueue> }): React.JSX.Element {
  const { data, networth, itemsById, profiles, isOwn, filters } = useInventory()
  const [metadataOpen, setMetadataOpen] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const inventory = data!
  const latest = networth[0]
  const filterLabel = filterLabelOf(filters)
  const includesMoney = networthIncludesMoney(filters)

  const computed = useMemo(() => {
    const excluded = (itemId: number): boolean => {
      const item = itemsById.get(itemId)
      return (
        (filters.limited && item?.is_limited !== 1) ||
        (filters.seasonal && !isSeasonal(item)) ||
        (filters.excludeObtainables && item?.is_limited !== 1 && !isSeasonal(item))
      )
    }
    const inRange = (value: number): boolean =>
      !rangeActive(filters.range) || (value >= filters.range[0] && (filters.range[1] >= MAX_VALUE_RANGE || value <= filters.range[1]))
    let inventoryValue = 0
    let duped = 0
    let itemCount = 0
    let originalItemCount = 0
    let dupedItemCount = 0
    for (const item of [...inventory.data, ...inventory.duplicates]) {
      if (filters.original && !item.isOriginalOwner) continue
      if (filters.nonOriginal && item.isOriginalOwner) continue
      if (excluded(item.item_id)) continue
      const value = item.isDuped ? dupedValue(item, itemsById.get(item.item_id)) : cleanValue(item, itemsById.get(item.item_id))
      if (!inRange(value)) continue
      itemCount++
      if (item.isOriginalOwner) originalItemCount++
      if (item.isDuped) {
        dupedItemCount++
        duped += value
      } else inventoryValue += value
    }
    return {
      inventoryValue,
      dupedValue: duped,
      networth: inventoryValue + duped + (includesMoney ? Number(inventory.money) || 0 : 0),
      itemCount,
      originalItemCount,
      dupedItemCount
    }
  }, [inventory, itemsById, filters, includesMoney])

  const active = filterLabel ? computed : null
  const totalItems = inventory.item_count + inventory.dupe_count
  const all = [...inventory.data, ...inventory.duplicates]
  const originalCount = active?.originalItemCount ?? all.filter((item) => item.isOriginalOwner).length
  const nonOriginalCount = (active?.itemCount ?? all.length) - originalCount
  const totalCash = latest?.inventory_value ?? computed.inventoryValue
  const totalNetworth = latest?.networth ?? computed.networth
  const totalDuped = latest?.duplicates_value ?? computed.dupedValue
  const hasDuped = (latest?.duplicates_value ?? 0) > 0 || inventory.duplicates.length > 0
  const tradeNote = (inventory.trade_note?.note ?? '').trim()
  const gamepasses = GAMEPASS_ORDER.filter((key) => inventory.gamepasses.includes(key))
  const botId = inventory.bot_id ? String(inventory.bot_id) : null
  const bot = botId ? profiles[botId] : undefined

  const copyNote = (): void => {
    void navigator.clipboard.writeText(tradeNote).then(() => showToast('Trade note copied to clipboard!'))
  }

  const gamepassBlock =
    gamepasses.length > 0 ? (
      <div>
        <h3 className="mb-2 text-sm font-medium text-primary-text">Owned Gamepasses ({inventory.gamepasses.length})</h3>
        <div className="flex flex-wrap gap-2">
          {gamepasses.map((key) => {
            const pass = GAMEPASSES[key]
            return (
              <button
                key={key}
                type="button"
                onClick={() => open(`https://www.roblox.com/game-pass/${pass.id}/${pass.slug}`)}
                className="group flex min-h-11 items-center gap-2 rounded-lg border border-border-card bg-tertiary-bg px-2 py-2 text-sm transition-colors hover:border-border-focus"
              >
                <img src={gamepassImage(key)} alt={key} className="h-8 w-8 shrink-0 object-contain" draggable={false} />
                <span className="text-sm leading-tight font-medium text-primary-text transition-colors group-hover:text-link">{pass.name}</span>
                <ThemeIcon icon="heroicons:arrow-right-20-solid" className="h-4 w-4 text-secondary-text opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            )
          })}
        </div>
      </div>
    ) : null

  const noteBlock = tradeNote ? (
    <div className="rounded-lg border border-border-card bg-tertiary-bg p-4">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="text-sm font-medium text-primary-text">Last Trade Note</h3>
        <InfoTip>This note comes from the user&apos;s last inventory scan.</InfoTip>
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" onClick={copyNote} className="text-left text-sm break-words whitespace-pre-wrap text-primary-text italic transition-opacity hover:opacity-80">
            &quot;{tradeNote}&quot;
            <ThemeIcon icon="heroicons-outline:clipboard" className="ml-1.5 inline h-4 w-4 align-[-0.2em] text-secondary-text" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">Click to copy</TooltipContent>
      </Tooltip>
    </div>
  ) : null

  const metadataBlock = (
    <div className="overflow-hidden rounded-lg border border-border-card bg-tertiary-bg text-sm">
      <button type="button" onClick={() => setMetadataOpen(!metadataOpen)} className="flex w-full items-center justify-between px-4 py-3">
        <span className="font-medium text-primary-text">Scan Metadata</span>
        <ThemeIcon
          icon="material-symbols:keyboard-arrow-down"
          className={cn('h-5 w-5 text-secondary-text transition-transform duration-200', metadataOpen && 'rotate-180')}
        />
      </button>
      {metadataOpen && (
        <div className="space-y-2 border-t border-border-card p-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-secondary-text">Scan Count:</span>
            <span className="font-medium text-primary-text">{inventory.scan_count}</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-secondary-text">First scanned on:</span>
            <span className="font-medium text-primary-text">
              {formatDate(inventory.created_at)}
              <span className="ml-1 text-xs text-secondary-text">({relativeTime(toSeconds(inventory.created_at))})</span>
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-secondary-text">Last scanned on:</span>
            <span className="font-medium text-primary-text">
              {formatDate(inventory.updated_at)}
              <span className="ml-1 text-xs text-secondary-text">({relativeTime(toSeconds(inventory.updated_at))})</span>
            </span>
          </div>
          {botId && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-secondary-text">Last scanned by:</span>
              <button
                type="button"
                onClick={() => open(`https://www.roblox.com/users/${botId}/profile`)}
                className="font-medium text-primary-text transition-colors hover:text-link"
              >
                {bot?.displayName || bot?.name || `Bot ${botId}`}
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-secondary-text">Queue Position:</span>
            <div className="flex flex-wrap items-center gap-2 font-medium text-primary-text">
              {!queue.checked ? (
                <span className="text-xs text-secondary-text">Not checked yet</span>
              ) : queue.loading ? (
                <span className="text-xs text-secondary-text">Loading...</span>
              ) : queue.queue ? (
                <span className="text-xs">
                  #{queue.queue.position.toLocaleString('en-US')} (Estimated wait: {formatScanQueueWait(queue.queue.delay)})
                </span>
              ) : (
                <span className="text-xs text-secondary-text">Not in scan queue</span>
              )}
              <button
                type="button"
                onClick={queue.refresh}
                disabled={queue.loading}
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-link hover:underline disabled:opacity-50"
              >
                {queue.loading ? <Spinner /> : <ThemeIcon icon="material-symbols:refresh" className="h-4 w-4" />}
                Check queue position
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button size="sm" onClick={() => setHistoryOpen(true)}>
              View Scan History
            </Button>
            {isOwn && (
              <Button size="sm" variant="secondary" onClick={() => open(`${WEBSITE}/settings?highlight=inventory-data-deletion`)}>
                <ThemeIcon icon="heroicons:trash" className="h-4 w-4 text-button-danger" />
                Delete inventory data
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="space-y-4">
      <div className={cn('grid grid-cols-2 gap-4', inventory.dupe_count > 0 ? '@lg:grid-cols-3 @4xl:grid-cols-5' : '@lg:grid-cols-4')}>
        <Stat
          label={active ? `${filterLabel} Items` : 'Total Items'}
          value={shortNumber(active ? active.itemCount : totalItems)}
          tip={`${active ? `${filterLabel} items` : 'Total items'}: ${(active ? active.itemCount : totalItems).toLocaleString('en-US')}`}
        />
        <Stat label="Original Items" value={shortNumber(originalCount)} tip={`Original items: ${originalCount.toLocaleString('en-US')}`} />
        <Stat label="Non-Original" value={shortNumber(nonOriginalCount)} tip={`Non-original items: ${nonOriginalCount.toLocaleString('en-US')}`} />
        {inventory.dupe_count > 0 && (
          <Stat
            label="Duped Items"
            value={shortNumber(active ? active.dupedItemCount : inventory.dupe_count)}
            tip={`Duped items: ${(active ? active.dupedItemCount : inventory.dupe_count).toLocaleString('en-US')}`}
          />
        )}
        <Stat
          label="Money"
          value={inventory.money == null ? 'Unknown' : shortMoney(inventory.money)}
          tip={inventory.money == null ? 'Money has not been recorded.' : `Money: $${inventory.money.toLocaleString('en-US')}`}
        />
      </div>

      <div className={cn('mt-4 grid grid-cols-1 gap-4 @md:grid-cols-2', hasDuped && '@4xl:grid-cols-3')}>
        <ValueCard
          label={active ? `${filterLabel} Clean Inventory Value` : 'Clean Inventory Value'}
          info={active ? `Only counts clean ${filterLabel} items' cash value.` : "Only counts clean items' cash value. Does not include cash value of duped items."}
          value={active ? active.inventoryValue : totalCash}
          tip={active ? `${filterLabel} clean inventory value` : 'Clean inventory value'}
        />
        <ValueCard
          label={active ? `${filterLabel} Networth` : 'Total Networth'}
          info={
            active
              ? `Clean ${filterLabel} item value plus duped ${filterLabel} item value${includesMoney ? ' and money' : ''}. Duped items use their clean value when no duped value is available.`
              : 'Clean inventory value plus duped item value and money. Duped items use their clean value when no duped value is available.'
          }
          value={active ? active.networth : totalNetworth}
          tip={active ? `${filterLabel} networth` : 'Total networth'}
        />
        {hasDuped && (
          <ValueCard
            className="@md:col-span-2 @4xl:col-span-1"
            label={active ? `${filterLabel} Duped Value` : 'Total Duped Value'}
            info={
              active
                ? `Combined value of all duped ${filterLabel} items. Uses clean value when no duped value is available.`
                : 'Combined value of all duped items in your inventory. Uses clean value when no duped value is available.'
            }
            value={active ? active.dupedValue : totalDuped}
            tip={active ? `${filterLabel} duped value` : 'Total duped value'}
          />
        )}
      </div>

      {gamepassBlock || noteBlock ? (
        <div className="mt-4 grid gap-4 @4xl:grid-cols-2 @4xl:items-start">
          <div className="space-y-4">
            {gamepassBlock}
            {noteBlock}
          </div>
          {metadataBlock}
        </div>
      ) : (
        <div className="mt-4">{metadataBlock}</div>
      )}

      <ScanHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} userId={inventory.user_id} />
    </div>
  )
}

export function UserInformation(): React.JSX.Element {
  const { data } = useInventory()
  const queue = useQueue(data!.user_id)
  return (
    <div className="rounded-lg border border-border-card bg-secondary-bg p-4 @lg:p-6">
      <h2 className="mb-4 text-xl font-semibold text-primary-text">User Information</h2>
      <ProfileSection queue={queue} />
      <StatsSection queue={queue} />
    </div>
  )
}
