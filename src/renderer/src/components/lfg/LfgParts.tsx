import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@renderer/contexts/AuthContext'
import { useRealtime } from '@renderer/contexts/RealtimeContext'
import { useTabState } from '@renderer/contexts/TabsContext'
import { useCurrentUser } from '@renderer/hooks/useCurrentUser'
import { usePaneActive } from '@renderer/hooks/usePaneActive'
import { showToast } from '@renderer/lib/toast'
import { usersApi } from '@renderer/lib/usersApi'
import { cn } from '@renderer/lib/utils'
import type { UserProfile } from '@shared/user'
import { Button } from '@renderer/components/ui/button'
import { Checkbox } from '@renderer/components/ui/checkbox'
import { ThemeIcon } from '@renderer/components/ui/theme-icon'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { UserAvatar } from '@renderer/components/messages/UserAvatar'
import { PresenceDot } from '@renderer/components/messages/PresenceDot'
import { UserProfilePopover } from '@renderer/components/user/UserProfilePopover'
import {
  fetchRegion,
  formatClosesIn,
  LFG_TITLE_MAX,
  lfgApi,
  lfgErrorMessage,
  lfgName,
  suggestedTags,
  topRatingTags,
  type LfgOption,
  type LfgOptions,
  type LfgPost,
  type LfgRatings,
  type LfgTagGroup,
  type LfgTeammates,
  type LfgUser,
  type OwnLfgPost
} from '@renderer/lib/lfgApi'

export const WEBSITE = 'https://jailbreakchangelogs.com'
const COUNTS_DEBOUNCE_MS = 2000
export const LFG_TITLE = 'block text-xl font-bold break-words text-primary-text sm:text-2xl'
export const LFG_DESCRIPTION = 'block leading-relaxed break-words whitespace-pre-wrap text-primary-text'
export const LFG_BADGE =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-border-card bg-tertiary-bg px-2 text-xs font-medium text-primary-text'
export const CHIP_ON = 'border-button-info bg-button-info/15'
export const lfgFieldClass =
  'w-full rounded-lg border border-border-card bg-tertiary-bg px-3 text-sm text-primary-text outline-none transition-colors placeholder:text-secondary-text hover:border-border-focus focus-visible:border-button-info data-[state=open]:border-button-info'
export const PANEL = 'space-y-3 rounded-2xl border border-border-card bg-secondary-bg p-5'

const TAG_ICONS: Record<string, string> = {
  cash_grinding: 'heroicons:banknotes',
  contract_grinding: 'heroicons:clipboard-document-list',
  airdrops: 'heroicons:gift',
  voice_chat: 'heroicons:microphone',
  roblox_chat: 'heroicons:chat-bubble-left-right',
  north_america: 'heroicons:globe-americas',
  south_america: 'heroicons:globe-americas',
  europe: 'heroicons:globe-europe-africa',
  middle_east: 'heroicons:globe-europe-africa',
  africa: 'heroicons:globe-europe-africa',
  asia: 'heroicons:globe-asia-australia',
  oceania: 'heroicons:globe-asia-australia'
}

const ACTIVITY_ART: Record<string, string> = {
  robberies: 'robberies',
  mansion_hopping: 'mansion-hopping',
  hyperchrome_grinding: 'hyperchrome',
  bounty_hunting: 'bounty-hunting'
}

export function Icon({ icon, className }: { icon: string; className?: string }): React.JSX.Element {
  return <ThemeIcon icon={icon} className={cn('h-4 w-4', className)} />
}

export type LfgRoute = { page: 'list' } | { page: 'post'; id: number } | { page: 'rate' }
export type LfgTab = 'browse' | 'groups' | 'history'

export interface LfgDraft {
  userId: string
  activity: string
  serverId?: number
  size: number
  tags: string[]
  title: string
  description: string
}

interface LfgState {
  options: LfgOptions | null
  optionsError: unknown
  retryOptions: () => void
  version: number
  refresh: () => void
  route: LfgRoute
  go: (route: LfgRoute) => void
  token: string | null
  userId: string | null
  ready: boolean
  requireRoblox: (action: () => void) => void
  teammates: LfgTeammates | null
  setTeammates: (data: LfgTeammates) => void
  onOpenGroup: (groupId: string) => void
  onMessageUser: (userId: string) => void
  tab: LfgTab
  setTab: (tab: LfgTab) => void
  activity: string
  setActivity: (activity: string) => void
  counts: Record<string, number>
  draft: LfgDraft | null
  setDraft: React.Dispatch<React.SetStateAction<LfgDraft | null>>
  newPost: (title?: string) => void
}

const LfgContext = createContext<LfgState | null>(null)

export function useLfg(): LfgState {
  const value = useContext(LfgContext)
  if (!value) throw new Error('useLfg must be used inside LfgProvider')
  return value
}

export function showLfgError(error: unknown): void {
  showToast(lfgErrorMessage(error))
}

export function LfgProvider({
  onOpenGroup,
  onMessageUser,
  children
}: {
  onOpenGroup: (groupId: string) => void
  onMessageUser: (userId: string) => void
  children: React.ReactNode
}): React.JSX.Element {
  const { token } = useAuth()
  const { user } = useCurrentUser()
  const { subscribe } = useRealtime()
  const [options, setOptions] = useState<LfgOptions | null>(null)
  const [optionsError, setOptionsError] = useState<unknown>(null)
  const [optionsTry, setOptionsTry] = useState(0)
  const [version, setVersion] = useState(0)
  const [route, go] = useTabState<LfgRoute>('lfg.route', { page: 'list' })
  const [teammates, setTeammates] = useState<LfgTeammates | null>(null)
  const userId = token && user ? String(user.id) : null
  const ready = !!userId && !!user?.roblox
  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  const [tab, setTab] = useTabState<LfgTab>('lfg.tab', 'browse')
  const [activity, setActivity] = useTabState('lfg.activity', '')
  const [savedDraft, setDraft] = useState<LfgDraft | null>(null)
  const draft = savedDraft?.userId === userId ? savedDraft : null
  const [counts, setCounts] = useState<Record<string, number>>({})

  useEffect(() => {
    if (!options) return
    let cancelled = false
    const timer = setTimeout(
      () =>
        Promise.all(options.activityChoices.map(({ value }) => lfgApi.count(value).then((total) => [value, total] as const))).then(
          (entries) => !cancelled && setCounts(Object.fromEntries(entries)),
          () => {}
        ),
      version ? COUNTS_DEBOUNCE_MS : 0
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [options, version])

  useEffect(() => {
    setOptionsError(null)
    lfgApi.options().then(setOptions, setOptionsError)
  }, [optionsTry])

  useEffect(
    () =>
      subscribe((message) => {
        if (message.action === 'refresh_lfg' || message.action === 'lfg_request_updated') refresh()
      }),
    [subscribe, refresh]
  )

  useEffect(() => {
    if (!token || !userId) return setTeammates(null)
    let cancelled = false
    lfgApi.teammates(token).then(
      (data) => !cancelled && setTeammates(data),
      () => {}
    )
    return () => {
      cancelled = true
    }
  }, [token, userId, version])

  const requireRoblox = (action: () => void): void => {
    if (!token) showToast('Log in to use Looking for Group.')
    else if (!ready) {
      showToast('Link your Roblox account on the website first.')
      void window.api.openExternal(`${WEBSITE}/settings`)
    } else action()
  }

  const newPost = (title = ''): void =>
    requireRoblox(() => {
      go({ page: 'list' })
      setTab('browse')
      if (userId && !draft) setDraft({ userId, activity, size: 4, tags: [], title: title.slice(0, LFG_TITLE_MAX), description: '' })
    })

  return (
    <LfgContext.Provider
      value={{
        options,
        optionsError,
        retryOptions: () => setOptionsTry((n) => n + 1),
        version,
        refresh,
        route,
        go,
        token,
        userId,
        ready,
        requireRoblox,
        teammates,
        setTeammates,
        onOpenGroup,
        onMessageUser,
        tab,
        setTab,
        activity,
        setActivity,
        counts,
        draft,
        setDraft,
        newPost
      }}
    >
      {children}
    </LfgContext.Provider>
  )
}

export interface Loaded<T> {
  data: T | undefined
  error: unknown
  loading: boolean
  reload: () => void
  setData: (data: T) => void
}

export function useLoad<T>(load: (() => Promise<T>) | null, deps: unknown[], pollMs?: number): Loaded<T> {
  const { version } = useLfg()
  const active = usePaneActive()
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load
  const enabled = !!load

  useEffect(() => {
    const run = loadRef.current
    if (!run) {
      setLoading(false)
      return undefined
    }
    let cancelled = false
    setLoading(true)
    run().then(
      (value) => {
        if (cancelled) return
        setData(value)
        setError(null)
        setLoading(false)
      },
      (err) => {
        if (cancelled) return
        setError(err)
        setLoading(false)
      }
    )
    const timer = pollMs && active ? setTimeout(() => setTick((t) => t + 1), pollMs) : undefined
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [enabled, version, tick, pollMs && active, ...deps])

  return { data, error: data === undefined ? error : null, loading, reload: () => setTick((t) => t + 1), setData }
}

export function usePresence(users: (LfgUser | undefined)[]): (user: LfgUser) => LfgUser {
  const { token } = useAuth()
  const ids = [...new Set(users.flatMap((user) => (user?.id ? [user.id] : [])))].sort().slice(0, 100)
  const key = ids.join(',')
  const [live, setLive] = useState<Record<string, LfgUser['presence']>>({})
  const active = usePaneActive()

  useEffect(() => {
    if (!active || !token || !key) return undefined
    let cancelled = false
    const load = (): void => {
      usersApi.getBatch(token, key.split(',')).then(
        (list) => !cancelled && setLive(Object.fromEntries(list.map((u) => [String(u.id), u.presence ?? null]))),
        () => {}
      )
    }
    load()
    const timer = setInterval(load, 60_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [active, token, key])

  return (user) => (user?.id && live[user.id] !== undefined ? { ...user, presence: live[user.id] } : user)
}

export function relative(seconds: number): string {
  const diff = seconds - Date.now() / 1000
  const abs = Math.abs(diff)
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (abs < 60) return format.format(Math.round(diff), 'second')
  if (abs < 3600) return format.format(Math.round(diff / 60), 'minute')
  if (abs < 86400) return format.format(Math.round(diff / 3600), 'hour')
  if (abs < 2592000) return format.format(Math.round(diff / 86400), 'day')
  if (abs < 31536000) return format.format(Math.round(diff / 2592000), 'month')
  return format.format(Math.round(diff / 31536000), 'year')
}

function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now())
  const active = usePaneActive()
  useEffect(() => {
    if (!active) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms, active])
  return now
}

export function LiveRelative({ at }: { at: number }): React.JSX.Element {
  useNow()
  return <span title={new Date(at * 1000).toLocaleString()}>{relative(at)}</span>
}

export function ActivityArt({ activity, className }: { activity: string; className?: string }): React.JSX.Element {
  return (
    <img
      src={`${WEBSITE}/lfg/${ACTIVITY_ART[activity] ?? 'private-server'}.webp`}
      alt=""
      draggable={false}
      className={cn('pointer-events-none object-cover', className)}
    />
  )
}

const asProfile = (user: LfgUser): UserProfile =>
  ({
    id: user.id,
    username: user.username,
    name: lfgName(user),
    global_name: lfgName(user),
    avatar: user.roblox_avatar || user.avatar_url || null,
    banner: null,
    supporter: user.premiumtype ?? 0,
    premiumtype: user.premiumtype,
    banned: null,
    flags: [],
    roblox: null,
    presence: user.presence
  }) as unknown as UserProfile

export function LfgAvatar({ user, className = 'h-8 w-8' }: { user: LfgUser; className?: string }): React.JSX.Element {
  return (
    <span className="relative block shrink-0">
      <UserAvatar id={user.id} profile={asProfile(user)} className={className} />
      {user.presence?.status === 'Online' && (
        <PresenceDot presence={asProfile(user).presence} className="absolute right-0 bottom-0 h-2.5 w-2.5" />
      )}
    </span>
  )
}

export function AvatarButton({ user, className }: { user: LfgUser; className?: string }): React.JSX.Element {
  return (
    <UserProfilePopover userId={user.id} profile={asProfile(user)}>
      <button
        type="button"
        aria-label={`View ${lfgName(user)}'s profile card`}
        className="relative z-10 block shrink-0 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
      >
        <LfgAvatar user={user} className={className} />
      </button>
    </UserProfilePopover>
  )
}

export function UserLink({ user, className }: { user: LfgUser; className?: string }): React.JSX.Element {
  return (
    <UserProfilePopover userId={user.id} profile={asProfile(user)}>
      <button type="button" className={cn('cursor-pointer text-primary-text transition-colors hover:text-link', className)}>
        {lfgName(user)}
      </button>
    </UserProfilePopover>
  )
}

export function LfgUserRow({ user }: { user: LfgUser }): React.JSX.Element {
  if (!user?.id) return <span className="text-sm text-secondary-text">Unknown user</span>
  return (
    <div className="flex min-w-0 items-center gap-2">
      <AvatarButton user={user} className="h-8 w-8" />
      <UserLink user={user} className="min-w-0 truncate text-sm font-medium" />
    </div>
  )
}

export function RatingTags({ ratings }: { ratings?: LfgRatings }): React.JSX.Element | null {
  const tags = topRatingTags(ratings)
  if (!tags.length) return null
  return (
    <ul aria-label="Top player ratings" className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li
          key={tag.value}
          className={cn(
            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium text-primary-text',
            tag.positive ? 'border-status-success/40 bg-status-success/10' : 'border-status-error/40 bg-status-error/10'
          )}
        >
          <Icon icon={tag.positive ? 'heroicons:hand-thumb-up' : 'heroicons:hand-thumb-down'} className="h-3 w-3" />
          {tag.label}
          <span className="text-secondary-text tabular-nums">{tag.count}</span>
        </li>
      ))}
    </ul>
  )
}

const STATUS = {
  open: ['Open', 'border-status-success/50', 'bg-status-success'],
  full: ['Full', 'border-status-warning/50', 'bg-status-warning'],
  closed: ['Closed', '', 'bg-secondary-text']
} as const

export function LfgStatus({ status }: { status: OwnLfgPost['status'] }): React.JSX.Element {
  const [label, border, dot] = STATUS[status] ?? STATUS.closed
  return (
    <span className={cn(LFG_BADGE, 'shrink-0', border)}>
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', dot)} />
      {label}
    </span>
  )
}

export function LfgCloses({ post }: { post: OwnLfgPost }): React.JSX.Element {
  const now = useNow()
  return post.status === 'closed' ? (
    <span>
      Posted <LiveRelative at={post.created_at} />
    </span>
  ) : (
    <span>Closes {formatClosesIn(post.expires_at, now)}</span>
  )
}

export function LfgPostMeta({
  post,
  hideStatus = false,
  children
}: {
  post: OwnLfgPost
  hideStatus?: boolean
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-8 items-center justify-between gap-2 sm:gap-3">
      <p className="flex items-center gap-1.5 text-xs whitespace-nowrap text-secondary-text sm:text-sm">
        <Icon icon="heroicons:clock" className="h-4 w-4" />
        <LfgCloses post={post} />
      </p>
      <div className="flex items-center gap-1">
        {children}
        {!hideStatus && <LfgStatus status={post.status} />}
      </div>
    </div>
  )
}

export function TagIcon({ tag, className }: { tag: string; className?: string }): React.JSX.Element {
  return <Icon icon={TAG_ICONS[tag] ?? 'heroicons:tag'} className={cn('h-3.5 w-3.5 text-secondary-text', className)} />
}

export function LfgTags({ tags, labels = {} }: { tags: string[]; labels?: Record<string, string> }): React.JSX.Element | null {
  if (!tags.length) return null
  return (
    <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag} className={LFG_BADGE}>
          <TagIcon tag={tag} />
          {labels[tag] ?? tag}
        </li>
      ))}
    </ul>
  )
}

export const lfgMembers = (post: OwnLfgPost, owner?: LfgUser): LfgUser[] =>
  (post.members ?? (owner ? [owner] : [])).filter((member) => member?.id)

function EmptySlot({ filled, className, iconClassName }: { filled: boolean; className: string; iconClassName: string }): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border border-border-card text-secondary-text',
        filled ? 'bg-quaternary-bg' : 'bg-tertiary-bg',
        className
      )}
    >
      <Icon icon={filled ? 'heroicons:user' : 'heroicons:plus'} className={cn(iconClassName, !filled && 'opacity-60')} />
    </span>
  )
}

export function MemberSlots({ post, user }: { post: OwnLfgPost; user?: LfgUser }): React.JSX.Element {
  const members = lfgMembers(post, user)
  return (
    <div className="flex flex-wrap gap-1">
      {Array.from({ length: post.max_members }, (_, index) =>
        members[index] ? (
          <AvatarButton key={index} user={members[index]} className="h-7 w-7" />
        ) : (
          <EmptySlot key={index} filled={index < post.member_count} className="h-7 w-7" iconClassName="h-3.5 w-3.5" />
        )
      )}
    </div>
  )
}

export function PlayersSection({
  post,
  size = post.max_members,
  children
}: {
  post: LfgPost
  size?: number
  children?: React.ReactNode
}): React.JSX.Element {
  const members = lfgMembers(post, post.user)
  const slots = post.status === 'closed' ? post.member_count : size
  return (
    <div className="-mx-5 border-t border-border-card px-5 pt-4 sm:-mx-6 sm:px-6">
      <div className="mb-3 flex h-8 items-center justify-between gap-3">
        <p className="font-semibold text-primary-text tabular-nums">
          {post.member_count} of {size} players
        </p>
        {children}
      </div>
      <ul className="grid grid-cols-4 gap-x-2 gap-y-3 @lg:grid-cols-5 @4xl:grid-cols-10">
        {Array.from({ length: slots }, (_, index) => {
          const member = members[index]
          const filled = index < post.member_count
          return (
            <li key={index} className="flex min-w-0 flex-col items-center gap-1.5 text-xs">
              {member ? (
                <AvatarButton user={member} className="h-12 w-12" />
              ) : (
                <EmptySlot filled={filled} className="h-12 w-12" iconClassName="h-5 w-5" />
              )}
              <span className={cn('max-w-full truncate', filled ? 'font-medium text-primary-text' : 'text-secondary-text')}>
                {member ? <UserLink user={member} /> : filled ? 'Player' : 'Open'}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export const LfgPostRow = memo(function LfgPostRow({
  post,
  labels = {},
  user,
  ratings,
  joinable = false,
  children
}: {
  post: OwnLfgPost
  labels?: Record<string, string>
  user?: LfgUser
  ratings?: LfgRatings
  joinable?: boolean
  children?: React.ReactNode
}): React.JSX.Element {
  const { go } = useLfg()
  const open = (): void => go({ page: 'post', id: post.id })
  return (
    <article className="group relative isolate flex flex-col gap-4 overflow-hidden rounded-xl border border-border-card bg-secondary-bg p-4 transition-colors hover:border-border-focus @lg:p-5 @4xl:flex-row @4xl:items-center @4xl:gap-6">
      <div className="absolute inset-y-0 right-0 -z-10 w-3/4 opacity-40 mask-l-from-10% mask-l-to-100% @4xl:w-1/2">
        <ActivityArt
          activity={post.activity}
          className="h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
        />
      </div>
      <div className={cn('grid min-w-0 flex-1 gap-x-3 gap-y-3 @lg:gap-x-4 @lg:gap-y-2', user?.id && 'grid-cols-[auto_minmax(0,1fr)]')}>
        {user?.id && (
          <div>
            <AvatarButton user={user} className="h-12 w-12" />
          </div>
        )}
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="min-w-0 text-lg font-semibold break-words">
              <button
                type="button"
                onClick={open}
                className="cursor-pointer text-left text-primary-text transition-colors after:absolute after:inset-0 after:rounded-xl hover:text-link"
              >
                {post.title}
              </button>
            </h3>
            <LfgStatus status={post.status} />
          </div>
          {(user?.id || post.description) && (
            <p className="line-clamp-2 text-sm break-words text-secondary-text">
              {user?.id && <UserLink user={user} className="relative z-10 font-medium" />}
              {user?.id && post.description && ': '}
              {post.description}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary-text">
            <span>{labels[post.activity] ?? post.activity}</span>
            <span className="inline-flex items-center gap-1">
              <Icon icon="heroicons:clock" className="h-3.5 w-3.5" />
              <LfgCloses post={post} />
            </span>
          </div>
        </div>
        {(post.tags.length > 0 || !!ratings) && (
          <div className={cn('min-w-0 space-y-2', user?.id && 'col-span-2 @lg:col-span-1 @lg:col-start-2')}>
            <LfgTags tags={post.tags} labels={labels} />
            <RatingTags ratings={ratings} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 @4xl:shrink-0 @4xl:justify-end @4xl:gap-5">
        <div className="flex shrink-0 items-center gap-2">
          <MemberSlots post={post} user={user} />
          <span className="text-sm font-medium text-primary-text tabular-nums">
            {post.member_count}/{post.max_members}
          </span>
        </div>
        <div className="relative z-10 flex flex-wrap items-center gap-2">
          {children}
          <Button size="sm" variant={joinable ? 'default' : 'secondary'} onClick={open}>
            {joinable ? 'Ask to join' : 'View post'}
          </Button>
        </div>
      </div>
    </article>
  )
})

export function OpenChatButton({
  groupId,
  className,
  closed = false
}: {
  groupId?: string | null
  className?: string
  closed?: boolean
}): React.JSX.Element | null {
  const { onOpenGroup } = useLfg()
  if (!groupId) return null
  return (
    <Button size="sm" variant={closed ? 'secondary' : 'default'} className={className} onClick={() => onOpenGroup(groupId)}>
      <Icon icon="heroicons:chat-bubble-left-right" />
      {closed ? 'View group chat' : 'Open group chat'}
    </Button>
  )
}

interface TagPickerProps {
  groups: LfgTagGroup[]
  selected: string[]
  onChange: (tags: string[]) => void
  max?: number
}

const toggleTag = (selected: string[], value: string): string[] =>
  selected.includes(value) ? selected.filter((tag) => tag !== value) : [...selected, value]

export function TagChecklist({ groups, selected, onChange, max }: TagPickerProps): React.JSX.Element {
  const [search, setSearch] = useState('')
  const term = search.trim().toLowerCase()
  const matches = groups
    .map(({ group, tags }) => ({ group, tags: tags.filter(({ label }) => label.toLowerCase().includes(term)) }))
    .filter(({ tags }) => tags.length > 0)
  const isDisabled = (value: string): boolean => max !== undefined && selected.length >= max && !selected.includes(value)
  return (
    <>
      <div className="relative p-2">
        <Icon
          icon="heroicons:magnifying-glass"
          className="pointer-events-none absolute top-1/2 left-5 h-4 w-4 -translate-y-1/2 text-secondary-text"
        />
        <input
          aria-label="Search tags"
          placeholder="Search tags"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            const first = matches[0]?.tags[0]?.value
            if (event.key !== 'Enter' || !term || !first) return
            event.preventDefault()
            if (isDisabled(first)) return
            onChange(toggleTag(selected, first))
            setSearch('')
          }}
          className={cn(lfgFieldClass, 'h-9 pl-9')}
        />
      </div>
      <div className="max-h-72 min-h-32 overflow-y-auto px-2">
        {matches.map(({ group, tags }) => (
          <fieldset key={group} className="mb-2 min-w-0">
            <legend className="px-2 py-1 text-xs font-semibold text-secondary-text">{group}</legend>
            {tags.map(({ value, label }) => (
              <label
                key={value}
                className={cn(
                  'flex min-h-9 items-center gap-2.5 rounded-md px-2 text-sm font-medium text-primary-text transition-colors',
                  isDisabled(value) ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-quaternary-bg'
                )}
              >
                <TagIcon tag={value} className="h-5 w-5" />
                <span className="mr-auto">{label}</span>
                <Checkbox
                  checked={selected.includes(value)}
                  disabled={isDisabled(value)}
                  onCheckedChange={() => onChange(toggleTag(selected, value))}
                />
              </label>
            ))}
          </fieldset>
        ))}
        {matches.length === 0 && <p className="px-2 py-6 text-center text-sm text-secondary-text">No tags match your search.</p>}
      </div>
      <div className="flex h-11 items-center justify-between border-t border-border-card pr-2 pl-4">
        <span aria-live="polite" className="text-xs text-secondary-text tabular-nums">
          {max === undefined ? `${selected.length} selected` : `${selected.length} of ${max} tags`}
        </span>
        <Button type="button" size="sm" variant="ghost" disabled={selected.length === 0} onClick={() => onChange([])}>
          Clear
        </Button>
      </div>
    </>
  )
}

export function TagPopover({ className, ...props }: React.ComponentProps<typeof PopoverContent>): React.JSX.Element {
  return <PopoverContent align="start" className={cn('w-[min(18rem,calc(100vw-2rem))] p-0 select-none', className)} {...props} />
}

function useRegion(enabled: boolean): string | undefined {
  const [region, setRegion] = useState<string>()
  useEffect(() => {
    if (enabled) void fetchRegion().then(setRegion)
  }, [enabled])
  return region
}

export function TagPicker({
  labels = {},
  suggest = false,
  ...picker
}: TagPickerProps & { max: number; labels?: Record<string, string>; suggest?: boolean }): React.JSX.Element {
  const { groups, selected, onChange, max } = picker
  const region = useRegion(suggest)
  const suggestions = suggest ? suggestedTags(groups, region) : []
  const full = selected.length >= max
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [anchor, setAnchor] = useState({ left: -1, top: 0 })
  return (
    <div className="relative flex flex-wrap items-center gap-1.5">
      {suggestions.map((tag) => (
        <ToggleChip
          key={tag}
          compact
          on={selected.includes(tag)}
          disabled={full && !selected.includes(tag)}
          onClick={() => onChange(toggleTag(selected, tag))}
        >
          <TagIcon tag={tag} />
          {labels[tag] ?? tag}
        </ToggleChip>
      ))}
      {selected
        .filter((tag) => !suggestions.includes(tag))
        .map((tag) => (
          <RemovableTag
            key={tag}
            tag={tag}
            label={labels[tag] ?? tag}
            className={suggest ? CHIP_ON : undefined}
            onRemove={() => onChange(toggleTag(selected, tag))}
          />
        ))}
      <Popover
        onOpenChange={(open) => {
          const button = buttonRef.current
          if (open && button) setAnchor({ left: button.offsetLeft, top: button.offsetTop })
        }}
      >
        <PopoverAnchor key={`${anchor.left},${anchor.top}`} className="pointer-events-none absolute h-7" style={anchor} />
        <PopoverTrigger asChild>
          <Button ref={buttonRef} type="button" size="sm" variant="secondary" className="h-7! rounded-md! px-2! text-xs">
            {suggest ? 'More tags' : full ? 'Change tags' : 'Add tags'}
            <Icon icon="heroicons:chevron-down" />
          </Button>
        </PopoverTrigger>
        <TagPopover>
          <TagChecklist {...picker} />
        </TagPopover>
      </Popover>
    </div>
  )
}

export function RemovableTag({
  tag,
  label,
  className,
  onRemove
}: {
  tag: string
  label: string
  className?: string
  onRemove: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={`Remove ${label}`}
      onClick={onRemove}
      className={cn(LFG_BADGE, 'cursor-pointer transition-colors hover:border-border-focus', className)}
    >
      <TagIcon tag={tag} />
      {label}
      <Icon icon="heroicons:x-mark" className="h-3.5 w-3.5 text-secondary-text" />
    </button>
  )
}

export function ToggleChip({
  on,
  compact = false,
  className,
  ...props
}: React.ComponentProps<'button'> & { on: boolean; compact?: boolean }): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        'inline-flex cursor-pointer items-center border text-primary-text transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        compact ? 'h-7 gap-1.5 rounded-md px-2 text-xs font-medium' : 'gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold',
        on ? CHIP_ON : 'border-border-card bg-tertiary-bg hover:bg-quaternary-bg',
        className
      )}
      {...props}
    />
  )
}

export function LfgSelect({
  value,
  options,
  onChange,
  prefix,
  className,
  ...props
}: Omit<React.ComponentProps<'button'>, 'value' | 'onChange'> & {
  value: string
  options: LfgOption[]
  onChange: (value: string) => void
  prefix?: string
}): React.JSX.Element {
  const label = useMemo(() => options.find((option) => option.value === value)?.label ?? value, [options, value])
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(lfgFieldClass, 'flex h-10 cursor-pointer items-center gap-2', className)} {...props}>
          {prefix && <span className="text-secondary-text">{prefix}</span>}
          <span className="truncate font-medium">{label}</span>
          <Icon icon="heroicons:chevron-down" className="ml-auto h-4 w-4 text-secondary-text" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-90 min-w-(--radix-popper-anchor-width) overflow-y-auto">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function LfgNotice({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }): React.JSX.Element {
  return (
    <div className="rounded-lg border border-border-card bg-secondary-bg p-8 text-center">
      <h3 className="text-lg font-semibold text-primary-text">{title}</h3>
      {children && <p className="mt-2 text-sm text-secondary-text">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }): React.JSX.Element {
  return <div className={cn('animate-pulse rounded-md bg-tertiary-bg', className)} />
}

export function LoadError({ error, retry }: { error: unknown; retry: () => void }): React.JSX.Element {
  return (
    <LfgNotice
      title="Couldn't load this"
      action={
        <Button variant="secondary" onClick={retry}>
          Retry
        </Button>
      }
    >
      {lfgErrorMessage(error)}
    </LfgNotice>
  )
}

export function Pagination({ page, count, onChange }: { page: number; count: number; onChange: (page: number) => void }): React.JSX.Element {
  return (
    <div className="mt-8 flex items-center justify-center gap-3">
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
