import { SidebarHeader } from '@renderer/components/ui/sidebar-header'
import { Button } from '@renderer/components/ui/button'
import { NAV_OFF, NAV_ON, NAV_ROW, NavCount, SectionHeader } from '@renderer/components/tracker/SidebarParts'
import { ClockIcon, SearchIcon, ThumbUpIcon, UserGroupIcon } from '@renderer/components/ui/inline-icons'
import { lfgApi } from '@renderer/lib/lfgApi'
import { cn } from '@renderer/lib/utils'
import { ActivityArt, Icon, useLfg, useLoad, type LfgTab } from './LfgParts'
import { AgeGroupMenu, GuidelinesMenu } from './LookingForGroup'

const NAV: { value: LfgTab | 'rate'; label: string; icon: (props: { className?: string }) => React.JSX.Element }[] = [
  { value: 'browse', label: 'Browse posts', icon: SearchIcon },
  { value: 'groups', label: 'My groups', icon: UserGroupIcon },
  { value: 'history', label: 'History', icon: ClockIcon },
  { value: 'rate', label: 'Rate teammates', icon: ThumbUpIcon }
]

const ROW = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium transition-colors'
const ROW_ON = 'bg-button-info/15 text-primary-text'
const ROW_OFF = 'text-secondary-text hover:bg-quaternary-bg hover:text-primary-text'

export function LfgSidebar(): React.JSX.Element {
  const { token, options, route, go, tab, setTab, activity, setActivity, counts, teammates, newPost } = useLfg()
  const posts = useLoad(token ? () => lfgApi.myPosts(token) : null, [token])
  const requests = useLoad(token ? () => lfgApi.myRequests(token) : null, [token])
  const toRate = (teammates?.teammates ?? []).filter((item) => !item.tags.length).length
  const totalOpen = Object.values(counts).reduce((sum, count) => sum + count, 0)
  const browsing = route.page === 'list' && tab === 'browse'

  const groups = [
    ...(posts.data ?? []).filter((post) => post.status !== 'closed').map((post) => ({ id: post.id, title: post.title, activity: post.activity, note: 'Your post' })),
    ...(requests.data ?? [])
      .filter((request) => request.status !== 'denied' && request.post.status !== 'closed')
      .map((request) => ({
        id: request.post.id,
        title: request.post.title,
        activity: request.post.activity,
        note: request.status === 'accepted' ? 'Joined' : 'Request pending'
      }))
  ]

  const hint = (value: LfgTab | 'rate'): string | undefined =>
    value === 'browse' && totalOpen ? totalOpen.toLocaleString('en-US') : value === 'rate' && toRate ? String(toRate) : undefined

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <SidebarHeader>
        <Button size="sm" className="w-full" onClick={() => newPost()}>
          <Icon icon="heroicons:plus" />
          New post
        </Button>
      </SidebarHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2">
        <nav>
          <SectionHeader label="Looking for Group" />
          <div className="space-y-0.5">
            {NAV.map((item) => {
              const on = item.value === 'rate' ? route.page === 'rate' : route.page === 'list' && tab === item.value
              return (
                <button
                  key={item.value}
                  type="button"
                  data-on={on}
                  onClick={() => {
                    if (item.value === 'rate') go({ page: 'rate' })
                    else {
                      setTab(item.value)
                      go({ page: 'list' })
                    }
                  }}
                  className={cn(NAV_ROW, on ? NAV_ON : NAV_OFF)}
                >
                  <item.icon className="h-[18px] w-[18px] shrink-0 text-tertiary-text transition-colors group-hover:text-secondary-text group-data-[on=true]:text-link" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {hint(item.value) && (
                    <NavCount
                      value={hint(item.value)!}
                      accent={item.value === 'rate'}
                      title={item.value === 'rate' ? `${hint(item.value)} teammates to rate` : `${hint(item.value)} open posts`}
                    />
                  )}
                </button>
              )
            })}
          </div>
        </nav>

        <div>
          <SectionHeader label="Activities" onClear={activity ? () => setActivity('') : undefined} />
          <div className="space-y-0.5">
            {options?.activityChoices.map((item) => {
              const on = browsing && activity === item.value
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={on}
                  data-on={on}
                  onClick={() => {
                    setActivity(on ? '' : item.value)
                    setTab('browse')
                    go({ page: 'list' })
                  }}
                  className={cn(ROW, 'group py-1.5', on ? ROW_ON : ROW_OFF)}
                >
                  <ActivityArt activity={item.options[0].value} className="h-7 w-10 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {counts[item.value] > 0 && <NavCount value={counts[item.value].toLocaleString('en-US')} title={`${counts[item.value].toLocaleString('en-US')} open posts`} />}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-1 flex-col">
          <SectionHeader label="Your groups" />
          {token && !groups.length && !(posts.data && requests.data) ? (
            <div className="space-y-1">
              {[0, 1].map((i) => (
                <div key={i} className="flex items-center gap-2.5 px-2.5 py-1.5">
                  <div className="h-7 w-10 shrink-0 animate-pulse rounded-md bg-tertiary-bg" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-3/4 animate-pulse rounded bg-tertiary-bg" />
                    <div className="h-2.5 w-1/3 animate-pulse rounded bg-tertiary-bg" />
                  </div>
                </div>
              ))}
            </div>
          ) : !token || !groups.length ? (
            <div className="flex flex-col items-center rounded-lg border border-dashed border-border-card px-3 py-4 text-center">
              <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-tertiary-bg text-secondary-text">
                <UserGroupIcon className="h-[18px] w-[18px]" />
              </span>
              <p className="text-sm font-medium text-primary-text">No groups yet</p>
              <p className="mt-0.5 text-xs text-secondary-text">
                {token ? 'Join a post or host your own and it will show up here.' : 'Log in to host or join groups.'}
              </p>
              {token && (
                <div className="mt-3 flex w-full gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 flex-1 text-xs"
                    onClick={() => {
                      setTab('browse')
                      go({ page: 'list' })
                    }}
                  >
                    Browse
                  </Button>
                  <Button size="sm" className="h-8 flex-1 text-xs" onClick={() => newPost()}>
                    New post
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
              {groups.map((group) => (
                <button
                  key={`${group.note}-${group.id}`}
                  type="button"
                  onClick={() => go({ page: 'post', id: group.id })}
                  className={cn(ROW, 'py-1.5', route.page === 'post' && route.id === group.id ? ROW_ON : ROW_OFF)}
                >
                  <ActivityArt activity={group.activity} className="h-8 w-8 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-primary-text">{group.title}</span>
                    <span className="block truncate text-[11px] font-normal text-tertiary-text">{group.note}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-border-primary p-2 [&>button:first-child]:flex-1">
        <AgeGroupMenu />
        <GuidelinesMenu />
      </div>
    </div>
  )
}
