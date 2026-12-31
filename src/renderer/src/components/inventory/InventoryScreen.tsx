import { useState } from 'react'
import { EmptyState } from '@renderer/components/ui/empty-state'
import { Button } from '@renderer/components/ui/button'
import { Comments } from '@renderer/components/values/itemdetail/ItemComments'
import { userDisplay } from '@renderer/lib/dupeDisplay'
import { useInventory, type InventoryTab } from './InventoryContext'
import { UserInformation } from './InventoryProfile'
import { InventoryItems } from './InventoryItems'
import { InventoryBreakdown } from './InventoryBreakdown'
import { MultipleCopies } from './MultipleCopies'
import { InventoryGraphs } from './InventoryGraphs'
import { HistoricalItems, ScanDatePicker } from './InventoryHistory'

export { InventoryProvider } from './InventoryContext'
export { InventorySidebar } from './InventorySidebar'

function ItemsSection(): React.JSX.Element {
  const { data } = useInventory()
  const [snapshot, setSnapshot] = useState({ userId: '', date: '' })
  const date = snapshot.userId === data!.user_id ? snapshot.date : ''
  const setDate = (next: string): void => setSnapshot({ userId: data!.user_id, date: next })
  return (
    <section className="rounded-lg border border-border-card bg-secondary-bg p-4 @lg:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-primary-text">Inventory Items</h2>
        <div className="flex flex-wrap items-center gap-2">
          <ScanDatePicker date={date} onChange={setDate} />
          {date && (
            <Button variant="secondary" size="sm" onClick={() => setDate('')}>
              Latest scan
            </Button>
          )}
        </div>
      </div>
      {date && (
        <div className="mb-4 rounded-lg border border-button-info/30 bg-button-info/10 px-4 py-3 text-sm text-primary-text">
          <p className="font-semibold">Historical inventory items</p>
          <p className="mt-1">
            Inventory dates filter only items and their trade histories. Profile, stats, other tabs, market values and current owner lookups always use the
            latest available data.
          </p>
        </div>
      )}
      {date ? <HistoricalItems date={date} /> : <InventoryItems />}
    </section>
  )
}

export function InventoryScreen(): React.JSX.Element {
  const { lookup, data, profiles, ownRobloxId, search, tab } = useInventory()
  const [visited, setVisited] = useState<ReadonlySet<InventoryTab>>(() => new Set([tab]))
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]))

  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-7xl space-y-6 px-5 py-6">
        <h1 className="text-2xl font-bold text-primary-text">Inventory Checker</h1>

        {lookup.status === 'idle' && (
          <EmptyState
            status={{
              icon: 'search',
              tone: 'neutral',
              title: 'Check a Jailbreak inventory',
              description: ownRobloxId
                ? 'Loading your inventory...'
                : 'Search a Roblox username or ID in the sidebar to see every item our bots scanned. Link your Roblox account to open your own inventory automatically.'
            }}
          />
        )}
        {lookup.status === 'loading' && (
          <EmptyState status={{ icon: 'spinner', tone: 'neutral', title: 'Loading inventory', description: 'Fetching the latest scan of this account.' }} />
        )}
        {lookup.status === 'error' && (
          <EmptyState
            status={{
              icon: 'userMinus',
              tone: 'error',
              title: lookup.robloxId ? 'No inventory found' : 'Account not found',
              description: lookup.robloxId ? `${userDisplay(profiles[lookup.robloxId], lookup.robloxId)}: ${lookup.message}` : lookup.message,
              action: lookup.robloxId ? { label: 'Try again', onClick: () => search(lookup.robloxId!) } : undefined
            }}
          />
        )}

        {data && (
          <>
            <UserInformation />
            <div>
              {visited.has('items') && <div hidden={tab !== 'items'}>{<ItemsSection />}</div>}
              {visited.has('breakdown') && <div hidden={tab !== 'breakdown'}>{<InventoryBreakdown />}</div>}
              {visited.has('copies') && <div hidden={tab !== 'copies'}>{<MultipleCopies />}</div>}
              {tab === 'graphs' && <InventoryGraphs />}
              {tab === 'comments' && <Comments
                  key={data.user_id}
                  itemId={Number(data.user_id)}
                  itemType="inventory"
                  title={`${userDisplay(profiles[data.user_id], data.user_id)}'s Inventory`}
                  link={`https://jailbreakchangelogs.com/inventories/${data.user_id}`}
                />}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
