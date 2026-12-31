import { useEffect, useRef, useState } from 'react'
import { useTabState } from '@renderer/contexts/TabsContext'
import { showToast } from '@renderer/lib/toast'
import { cn } from '@renderer/lib/utils'
import { Button } from '@renderer/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import {
  LFG_DESCRIPTION_MAX,
  LFG_MAX_TAGS,
  LFG_SIZES,
  LFG_TITLE_MAX,
  LFG_TITLE_MIN,
  OWN_SERVER,
  lfgApi,
  lfgErrorCode,
  lfgErrorMessage,
  lfgName,
  tagGroupsFor,
  type LfgAgeGroup,
  type LfgPost,
  type LfgTeammate,
  type RatingTag
} from '@renderer/lib/lfgApi'
import {
  ActivityArt,
  AvatarButton,
  Icon,
  LfgAvatar,
  LfgNotice,
  LfgPostRow,
  LfgSelect,
  LiveRelative,
  LoadError,
  OpenChatButton,
  Pagination,
  RemovableTag,
  Skeleton,
  TagChecklist,
  TagPicker,
  TagPopover,
  ToggleChip,
  UserLink,
  WEBSITE,
  lfgFieldClass,
  type LfgDraft,
  showLfgError,
  useLfg,
  useLoad,
  usePresence
} from './LfgParts'
import { LfgPostDetails } from './LfgPostDetails'

export { LfgProvider } from './LfgParts'


const REQUEST_STATUS: Record<string, string> = {
  pending: 'Waiting for an answer',
  accepted: 'Accepted',
  denied: 'Denied'
}
const LIST = 'space-y-3'
const SEARCH_DEBOUNCE_MS = 300


function RowSkeletons(): React.JSX.Element {
  return (
    <div className={LIST} aria-busy="true">
      {[1, 2, 3].map((key) => (
        <Skeleton key={key} className="h-36 w-full rounded-xl" />
      ))}
    </div>
  )
}

function EmptyState({ icon, title, text, children }: { icon: string; title: string; text: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="rounded-2xl border border-border-card bg-secondary-bg px-5 py-10 text-center">
      <div className="relative mx-auto mb-5 w-fit">
        <div className="absolute inset-0 rounded-full bg-linear-to-r from-border-focus/20 to-button-info-hover/20 blur-xl" />
        <div className="relative rounded-full border border-border-focus/30 bg-secondary-bg p-4">
          <Icon icon={icon} className="h-9 w-9 text-border-focus" />
        </div>
      </div>
      <h2 className="mb-1 text-lg font-semibold break-words text-primary-text">{title}</h2>
      <p className="mx-auto mb-6 max-w-sm text-sm leading-relaxed text-secondary-text">{text}</p>
      <div className="flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  )
}

const GUIDELINES = [
  { icon: 'heroicons:tag', title: 'Pick what fits', text: 'Choose the right activity, tags and region, and keep it about Jailbreak.' },
  {
    icon: 'heroicons:clipboard-document-list',
    title: 'Say what you need',
    text: 'Mention anything players need to join, like a gamepass, vehicle or level.'
  },
  { icon: 'heroicons:microphone', title: 'Voice chat', text: 'Add the Voice Chat tag if you want to talk while you play.' },
  {
    icon: 'heroicons:identification',
    title: 'Age groups',
    text: "Roblox limits chat by age, so set yours with the Age group button. Only you can see it. Don't put your age in a post."
  },
  { icon: 'heroicons:hand-thumb-up', title: 'Be respectful', text: 'No harassment, toxicity or arguing, and no trolling players you let in.' },
  { icon: 'heroicons:check-circle', title: "Close it when you're done", text: 'Closing your post also closes the group chat.' }
]

export function GuidelinesMenu(): React.JSX.Element {
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button type="button" size="sm" variant="secondary" className="px-2.5!" aria-label="Post guidelines">
              <Icon icon="heroicons:document-check" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Post guidelines</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" sideOffset={12} className="max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto p-0">
        <p className="flex h-12 items-center border-b border-border-card px-4 font-semibold text-primary-text">Post guidelines</p>
        <ul className="space-y-3.5 p-4">
          {GUIDELINES.map(({ icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <Icon icon={icon} className="mt-0.5 h-5 w-5 text-border-focus" />
              <div className="text-sm">
                <p className="font-medium text-primary-text">{title}</p>
                <p className="text-secondary-text">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="border-t border-border-card px-4 py-3 text-xs text-secondary-text">
          Breaking these can get your post removed, or your access to Looking for Group taken away. If someone else breaks them, report
          their post or their message in the group chat.
        </p>
      </PopoverContent>
    </Popover>
  )
}

function AgeGroupForm(): React.JSX.Element {
  const { token } = useLfg()
  const query = useLoad(token ? () => lfgApi.ageGroup(token) : null, [token])
  const [picked, setPicked] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const data = query.data
  const value = picked ?? data?.age_group ?? null
  const locked = !!data?.age_group && !!data.can_change_at

  const save = async (action: () => Promise<LfgAgeGroup>, done: string): Promise<void> => {
    setSaving(true)
    try {
      query.setData(await action())
      setPicked(null)
      showToast(done)
    } catch (error) {
      showLfgError(error)
    } finally {
      setSaving(false)
    }
  }

  if (query.error) {
    return (
      <p role="alert" className="text-sm text-status-error">
        {lfgErrorMessage(query.error)}
      </p>
    )
  }
  if (!data || !token) return <Skeleton className="h-28 w-full rounded-lg" />
  return (
    <>
      <div role="group" aria-label="Age group" className="grid grid-cols-4 gap-2">
        {data.options.map((option) => (
          <ToggleChip
            key={option}
            on={value === option}
            disabled={saving || (locked && option !== data.age_group)}
            onClick={() => setPicked(option)}
            className="px-1!"
          >
            <span className="w-full text-center whitespace-nowrap">{option}</span>
          </ToggleChip>
        ))}
      </div>
      <p className="mt-3 text-xs text-secondary-text">
        {data.age_group && data.can_change_at
          ? `You can remove it any time, or switch to another from ${new Date(data.can_change_at * 1000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`
          : 'You can remove it any time.'}
      </p>
      {(data.age_group || !locked) && (
        <div className="mt-4 flex justify-end gap-2">
          {data.age_group && (
            <Button size="sm" variant="ghost" disabled={saving} onClick={() => void save(() => lfgApi.clearAgeGroup(token), 'Age group removed')}>
              Remove
            </Button>
          )}
          {!locked && (
            <Button
              size="sm"
              disabled={saving || !value || value === data.age_group}
              onClick={() => value && void save(() => lfgApi.setAgeGroup(token, value), 'Age group saved')}
            >
              {saving ? 'Saving...' : 'Save'}
            </Button>
          )}
        </div>
      )}
    </>
  )
}

export function AgeGroupMenu(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Age group"
          className={cn(lfgFieldClass, 'flex h-9 w-auto cursor-pointer items-center gap-2 text-xs font-medium')}
        >
          <Icon icon="heroicons:identification" className="h-4 w-4 text-secondary-text" />
          <span>Age group</span>
          <Icon icon="heroicons:chevron-down" className="h-4 w-4 text-secondary-text" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex h-12 items-center justify-between gap-3 border-b border-border-card px-4">
          <p className="font-semibold text-primary-text">Age group</p>
          <p className="flex items-center gap-1.5 text-xs text-secondary-text">
            <Icon icon="heroicons:lock-closed" className="h-3.5 w-3.5" />
            Only you can see this
          </p>
        </div>
        <div className="p-4">
          <p className="mb-4 text-sm text-secondary-text">
            Roblox limits chat by age, so this keeps your groups close in age. You still see every post. It&apos;s only checked when you
            join players who set one too.
          </p>
          {open && <AgeGroupForm />}
        </div>
      </PopoverContent>
    </Popover>
  )
}

const COMMUNITY = 'community'
const SIZE_OPTIONS = LFG_SIZES.map((count) => ({ value: String(count), label: `${count} players` }))

function ServerSelect({ serverId, onChange }: { serverId?: number; onChange: (serverId?: number) => void }): React.JSX.Element {
  const { token, userId } = useLfg()
  const servers = useLoad(token && userId ? () => lfgApi.servers(token, userId) : null, [token, userId])
  return (
    <>
      <LfgSelect
        aria-label="Private server"
        prefix="Server"
        value={serverId === undefined ? COMMUNITY : String(serverId)}
        options={[
          { value: COMMUNITY, label: 'Community server' },
          ...(servers.data ?? []).map((server, index, all) => ({
            value: String(server.id),
            label: all.length > 1 ? `My server #${index + 1}` : 'My server'
          }))
        ]}
        onChange={(value) => onChange(value === COMMUNITY ? undefined : Number(value))}
        className="h-9 w-auto max-w-72 text-xs"
      />
      {servers.error ? (
        <button type="button" onClick={servers.reload} className="cursor-pointer text-xs text-link transition-colors hover:text-link-hover">
          Couldn&apos;t load your servers. Retry
        </button>
      ) : (
        servers.data?.length === 0 && <span className="text-xs text-secondary-text">Submit your own server from the Private Servers tab</span>
      )}
    </>
  )
}

function Composer({
  draft,
  onChange,
  onClose,
  onCreated
}: {
  draft: LfgDraft
  onChange: (patch: Partial<LfgDraft>) => void
  onClose: () => void
  onCreated: (post: LfgPost) => void
}): React.JSX.Element {
  const { token, options, retryOptions, optionsError, refresh } = useLfg()
  const { activity: choiceValue, serverId, size, tags, title, description } = draft
  const [saving, setSaving] = useState(false)
  const messageRef = useRef<HTMLTextAreaElement>(null)
  const choice = options?.activityChoices.find(({ value }) => value === choiceValue)
  const picksServer = (choice?.options.length ?? 0) > 1
  const community = choice?.options.find(({ value }) => value !== OWN_SERVER)
  const activity = picksServer && serverId !== undefined ? OWN_SERVER : (community?.value ?? '')
  const allTagGroups = options?.tagGroups ?? []
  const tagGroups = activity ? tagGroupsFor(activity, allTagGroups) : allTagGroups
  const missing = !activity
    ? 'Pick an activity'
    : title.trim().length < LFG_TITLE_MIN
      ? `Add a title of at least ${LFG_TITLE_MIN} characters`
      : null

  const chooseActivity = (value: string, first: string): void => {
    const allowed = tagGroupsFor(first, allTagGroups).flatMap((group) => group.tags.map((tag) => tag.value))
    onChange({ activity: value, serverId: undefined, tags: tags.filter((tag) => allowed.includes(tag)) })
  }

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (saving || missing || !token) return
    setSaving(true)
    try {
      const post = await lfgApi.create(token, {
        activity,
        title: title.trim(),
        description: description.trim(),
        tags,
        max_members: size,
        ...(activity === OWN_SERVER ? { server_id: serverId } : {})
      })
      showToast('Post created')
      refresh()
      onCreated(post)
    } catch (error) {
      showLfgError(error)
      setSaving(false)
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      {activity && (
        <div className="absolute inset-y-0 right-0 -z-10 w-3/4 opacity-40 mask-l-from-10% mask-l-to-100% @4xl:w-1/2">
          <ActivityArt activity={activity} className="h-full w-full" />
        </div>
      )}
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 gap-y-4 p-4">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="Discard post"
              disabled={saving}
              onClick={onClose}
              className="mt-0.5 h-6 w-6 cursor-pointer rounded-md text-secondary-text transition-colors hover:text-primary-text"
            >
              <Icon icon="heroicons:x-mark" className="h-6 w-6" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Discard post</TooltipContent>
        </Tooltip>
        <div>
          <input
            aria-label="Title"
            autoFocus
            maxLength={LFG_TITLE_MAX}
            value={title}
            onChange={(event) => onChange({ title: event.target.value })}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              messageRef.current?.focus()
            }}
            placeholder="Title"
            className="w-full bg-transparent text-lg font-semibold text-primary-text outline-none placeholder:text-secondary-text"
          />
          <textarea
            ref={messageRef}
            aria-label="Message (optional)"
            maxLength={LFG_DESCRIPTION_MAX}
            value={description}
            onChange={(event) => onChange({ description: event.target.value })}
            placeholder="What should people know?"
            className="mt-1 block max-h-60 min-h-18 w-full resize-none bg-transparent text-sm leading-relaxed text-primary-text outline-none [field-sizing:content] placeholder:text-secondary-text"
          />
        </div>
        {optionsError ? (
          <div className="col-start-2">
            <Button type="button" size="sm" variant="secondary" onClick={retryOptions}>
              Couldn&apos;t load options. Retry
            </Button>
          </div>
        ) : !options ? (
          <Skeleton className="col-start-2 h-24 w-full rounded-lg" />
        ) : (
          <>
            <Icon icon="heroicons:flag" className="mt-1 h-5 w-5 justify-self-center text-secondary-text" />
            <div role="group" aria-label="Activity" className="flex flex-wrap items-center gap-1.5">
              {options.activityChoices.map((item) => (
                <ToggleChip key={item.value} compact on={item.value === choiceValue} onClick={() => chooseActivity(item.value, item.options[0].value)}>
                  {item.label}
                </ToggleChip>
              ))}
            </div>
            <Icon icon="heroicons:tag" className="mt-1 h-5 w-5 justify-self-center text-secondary-text" />
            <TagPicker
              suggest
              groups={tagGroups}
              labels={options.labels}
              selected={tags}
              onChange={(next) => onChange({ tags: next })}
              max={LFG_MAX_TAGS}
            />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border-card px-4 py-3">
        <LfgSelect
          aria-label="Group size"
          prefix="Group size"
          value={String(size)}
          options={SIZE_OPTIONS}
          onChange={(value) => onChange({ size: Number(value) })}
          className="h-9 w-auto text-xs"
        />
        {picksServer && <ServerSelect serverId={serverId} onChange={(next) => onChange({ serverId: next })} />}
        <div className="ml-auto flex items-center gap-3">
          <p aria-live="polite" className="flex items-center gap-1.5 text-xs text-secondary-text">
            <Icon icon={!activity ? 'heroicons:flag' : missing ? 'heroicons:pencil' : 'heroicons:clock'} className="h-4 w-4" />
            {missing ?? 'Closes after 6 hours'}
          </p>
          <Button type="submit" size="sm" disabled={saving || !!missing || !options}>
            {saving ? 'Posting...' : 'Post'}
          </Button>
        </div>
      </div>
    </form>
  )
}

function LfgCreateFlow({
  draft,
  onChange,
  onClose
}: {
  draft: LfgDraft
  onChange: (patch: Partial<LfgDraft>) => void
  onClose: () => void
}): React.JSX.Element {
  const { token, go } = useLfg()
  const posts = useLoad(token ? () => lfgApi.myPosts(token) : null, [token])
  const openPost = posts.data?.find((post) => post.status !== 'closed')
  const [created, setCreated] = useState(false)
  return (
    <section
      aria-label="New post"
      className="relative isolate mb-3 overflow-hidden rounded-xl border border-border-card bg-secondary-bg transition-colors focus-within:border-button-info"
    >
      {posts.data === undefined && !posts.error ? (
        <Skeleton className="h-64 w-full" />
      ) : openPost && !created ? (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-primary-text">You already have an open post. Close it before making another one.</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => go({ page: 'post', id: openPost.id })}>
              View your post
            </Button>
          </div>
        </div>
      ) : (
        <Composer
          draft={draft}
          onChange={onChange}
          onClose={onClose}
          onCreated={(post) => {
            setCreated(true)
            onClose()
            go({ page: 'post', id: post.id })
          }}
        />
      )}
    </section>
  )
}

function BrowsePosts({
  draft,
  onDraft,
  onNewPost,
  onDiscard
}: {
  draft: LfgDraft | null
  onDraft: (patch: Partial<LfgDraft>) => void
  onNewPost: (title: string) => void
  onDiscard: () => void
}): React.JSX.Element {
  const { token, userId, options, activity, setActivity, counts } = useLfg()
  const [query, setQuery] = useTabState('lfg.query', '')
  const [tags, setTagsRaw] = useTabState<string[]>('lfg.tags', [])
  const [sort, setSort] = useTabState('lfg.sort', '')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState(query)
  const tagKey = tags.join(',')
  useEffect(() => setPage(1), [activity])

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() !== query) {
        setQuery(search.trim())
        setPage(1)
      }
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search])

  const posts = useLoad(
    () => lfgApi.list(token, { query, activity, tags: tagKey ? tagKey.split(',') : [], sort, page }),
    [token, query, activity, tagKey, sort, page],
    userId ? undefined : 60_000
  )

  const filtered = !!(query || activity || tags.length)
  const totalPages = posts.data?.total_pages ?? 0
  const activityLabel = options?.activityChoices.find(({ value }) => value === activity)?.label
  const setTags = (next: string[]): void => {
    setTagsRaw(next)
    setPage(1)
  }
  const clear = (): void => {
    setQuery('')
    setSearch('')
    setActivity('')
    setTagsRaw([])
    setPage(1)
  }

  const postRow = (post: LfgPost): React.JSX.Element => (
    <LfgPostRow
      key={post.id}
      post={post}
      user={post.user}
      ratings={post.ratings}
      labels={options?.labels}
      joinable={post.status === 'open' && String(post.user?.id) !== userId}
    />
  )

  return (
    <div>
      {draft ? (
        <LfgCreateFlow draft={draft} onChange={onDraft} onClose={onDiscard} />
      ) : (
        <form
          role="search"
          className="mb-3 flex items-center gap-2 rounded-xl border border-border-card bg-secondary-bg p-2 pl-3 transition-colors focus-within:border-button-info"
          onSubmit={(event) => {
            event.preventDefault()
            setQuery(search.trim())
            setPage(1)
          }}
        >
          <Icon icon="heroicons:magnifying-glass" className="h-5 w-5 text-secondary-text" />
          <input
            type="search"
            maxLength={100}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search or create a post"
            aria-label="Search or create a post"
            className="h-9 min-w-0 flex-1 bg-transparent text-ellipsis text-primary-text outline-none placeholder:text-secondary-text [&::-webkit-search-cancel-button]:hidden"
          />
          <Button type="button" size="sm" aria-label="New post" onClick={() => onNewPost(search.trim())}>
            <Icon icon="heroicons:plus" />
            New post
          </Button>
        </form>
      )}
      <div role="group" aria-label="Activity" className="mb-6 hidden auto-cols-fr grid-flow-col gap-2 @2xl:grid @5xl:gap-3">
        {options?.activityChoices.map((item) => {
          const on = activity === item.value
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setActivity(on ? '' : item.value)
                setPage(1)
              }}
              className={cn(
                'group relative aspect-video cursor-pointer overflow-hidden rounded-xl border text-left transition-colors',
                on ? 'border-button-info ring-2 ring-button-info' : 'border-border-card hover:border-border-focus'
              )}
            >
              <ActivityArt
                activity={item.options[0].value}
                className="absolute inset-0 h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
              />
              <span className="absolute inset-0 bg-linear-to-t from-black/85 via-black/30 to-transparent" />
              <span className="absolute inset-x-2.5 bottom-2 flex items-end justify-between gap-2 text-xs leading-tight font-semibold text-white @4xl:text-sm @6xl:inset-x-3 @6xl:bottom-2.5 @6xl:text-base">
                {item.label}
                {on && <Icon icon="heroicons:check-circle-solid" className="h-5 w-5" />}
              </span>
              {counts[item.value] > 0 && (
                <span className="absolute top-2 right-2 hidden rounded-[4px] border border-white/15 bg-black/70 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums @5xl:block">
                  {counts[item.value].toLocaleString('en-US')} open
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant={tags.length ? 'default' : 'secondary'} className="h-9!">
                <Icon icon="rivet-icons:filter" />
                Filter{tags.length ? ` (${tags.length})` : ''}
                <Icon icon="heroicons:chevron-down" />
              </Button>
            </PopoverTrigger>
            <TagPopover>
              <TagChecklist groups={options?.tagGroups ?? []} selected={tags} onChange={setTags} />
            </TagPopover>
          </Popover>
          {options && options.sorts.length > 0 && (
            <LfgSelect
              aria-label="Sort posts"
              prefix="Sort:"
              value={sort || options.sorts[0].value}
              options={options.sorts}
              onChange={(value) => {
                setSort(value)
                setPage(1)
              }}
              className="h-9 w-auto text-xs"
            />
          )}
          {!!posts.data?.total && (
            <p className="text-sm text-secondary-text @lg:ml-1">
              {posts.data.total.toLocaleString('en-US')} open {posts.data.total === 1 ? 'post' : 'posts'}
            </p>
          )}
        </div>
        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {tags.map((tag) => (
              <RemovableTag
                key={tag}
                tag={tag}
                label={options?.labels[tag] ?? tag}
                onRemove={() => setTags(tags.filter((value) => value !== tag))}
              />
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={() => setTags([])}>
              Clear all
            </Button>
          </div>
        )}
      </div>
      {posts.data === undefined && !posts.error ? (
        <RowSkeletons />
      ) : posts.error ? (
        <LoadError error={posts.error} retry={posts.reload} />
      ) : !posts.data?.items.length ? (
        <EmptyState
          icon={query || tags.length ? 'heroicons:magnifying-glass' : 'heroicons:users'}
          title={
            query
              ? `No posts for "${query}"`
              : tags.length
                ? 'No posts match your filters'
                : activityLabel
                  ? `No ${activityLabel} posts right now`
                  : 'No open posts right now'
          }
          text="Start your own and other players can ask to join. You choose who gets in."
        >
          <Button size="sm" disabled={!!draft} onClick={() => onNewPost(search.trim())}>
            <Icon icon="heroicons:plus" />
            New post
          </Button>
          {(filtered || page > 1) && (
            <Button size="sm" variant="secondary" onClick={clear}>
              Show all posts
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <div className={LIST}>
            {posts.data.items.map(postRow)}
            {page >= totalPages && !draft && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-border-card p-4 @lg:p-5">
                <div>
                  <h3 className="font-semibold text-primary-text">Can&apos;t find the right group?</h3>
                  <p className="text-sm text-secondary-text">Start your own and choose who joins.</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => onNewPost('')}>
                  <Icon icon="heroicons:plus" />
                  New post
                </Button>
              </div>
            )}
          </div>
          {totalPages > 1 && <Pagination count={totalPages} page={page} onChange={setPage} />}
        </>
      )}
    </div>
  )
}

function RatePrompt(): React.JSX.Element | null {
  const { teammates: data, go } = useLfg()
  const teammates = data?.teammates ?? []
  if (!teammates.length) return null
  const waiting = teammates.filter((item) => !item.tags.length)
  const shown = waiting.length ? waiting : teammates
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border-card bg-secondary-bg p-4 @lg:p-5">
      <div className="flex -space-x-2">
        {shown.slice(0, 4).map((item) => (
          <AvatarButton key={item.user.id} user={item.user} className="h-10 w-10" />
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold text-primary-text">
          {waiting.length ? `Rate ${waiting.length} ${waiting.length === 1 ? 'teammate' : 'teammates'}` : 'You rated all your teammates'}
        </h2>
        <p className="text-sm text-secondary-text">
          {waiting.length ? "Help others know who they're playing with." : "Thanks for helping others know who they're playing with."}
        </p>
      </div>
      <Button size="sm" variant={waiting.length ? 'default' : 'secondary'} className="ml-auto" onClick={() => go({ page: 'rate' })}>
        {waiting.length ? 'Rate' : 'View ratings'}
      </Button>
    </div>
  )
}

function MyGroups({ onCreate, onBrowse }: { onCreate: () => void; onBrowse: () => void }): React.JSX.Element {
  const { token, options, refresh } = useLfg()
  const labels = options?.labels
  const [cancelling, setCancelling] = useState<number | null>(null)
  const posts = useLoad(token ? () => lfgApi.myPosts(token) : null, [token])
  const requests = useLoad(token ? () => lfgApi.myRequests(token) : null, [token])

  if (posts.error || requests.error) {
    return (
      <LoadError
        error={posts.error ?? requests.error}
        retry={() => {
          posts.reload()
          requests.reload()
        }}
      />
    )
  }
  if (!posts.data || !requests.data || !token) return <RowSkeletons />

  const cancel = async (id: number): Promise<void> => {
    setCancelling(id)
    try {
      await lfgApi.cancel(token, id)
    } catch (error) {
      showLfgError(error)
    } finally {
      setCancelling(null)
      requests.reload()
      refresh()
    }
  }
  const heading = 'mb-3 text-lg font-semibold text-primary-text'
  return (
    <div className="space-y-8">
      <RatePrompt />
      {!posts.data.length && !requests.data.length && (
        <EmptyState
          icon="heroicons:users"
          title="No groups yet"
          text="Your posts and requests to join show up here. Start your own group or find one that's already open."
        >
          <Button size="sm" onClick={onCreate}>
            <Icon icon="heroicons:plus" />
            New post
          </Button>
          <Button size="sm" variant="secondary" onClick={onBrowse}>
            Browse groups
          </Button>
        </EmptyState>
      )}
      {posts.data.length > 0 && (
        <section>
          <h2 className={heading}>Your posts</h2>
          <div className={LIST}>
            {posts.data.map((post) => (
              <LfgPostRow key={post.id} post={post} labels={labels}>
                <OpenChatButton groupId={post.group_id} closed={post.status === 'closed'} />
              </LfgPostRow>
            ))}
          </div>
        </section>
      )}
      {requests.data.length > 0 && (
        <section>
          <h2 className={heading}>Your requests to join</h2>
          <div className={LIST}>
            {requests.data.map((item) => (
              <LfgPostRow key={item.post.id} post={item.post} user={item.post.user} ratings={item.post.ratings} labels={labels}>
                <OpenChatButton groupId={item.group_id} closed={item.post.status === 'closed'} />
                {item.status === 'pending' && (
                  <Button size="sm" variant="ghost" disabled={cancelling === item.post.id} onClick={() => void cancel(item.post.id)}>
                    Cancel request
                  </Button>
                )}
                <span className="text-xs text-secondary-text">{REQUEST_STATUS[item.status] ?? item.status}</span>
              </LfgPostRow>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function GroupHistory({ onBrowse }: { onBrowse: () => void }): React.JSX.Element {
  const { token, options, go, onMessageUser } = useLfg()
  const labels = options?.labels
  const [page, setPage] = useState(1)
  const history = useLoad(token ? () => lfgApi.history(token, page) : null, [token, page])
  const withPresence = usePresence(history.data?.items.flatMap((item) => item.members) ?? [])

  if (history.error) return <LoadError error={history.error} retry={history.reload} />
  if (!history.data) return <RowSkeletons />
  if (!history.data.items.length) {
    return (
      <EmptyState icon="heroicons:clock" title="No group history yet" text="Groups you've been in show up here, so you can find the players again.">
        <Button size="sm" onClick={onBrowse}>
          Browse groups
        </Button>
      </EmptyState>
    )
  }
  return (
    <div className={LIST}>
      {history.data.items.map((item) => (
        <article
          key={item.group_id}
          className={cn(
            'group relative isolate flex flex-col gap-4 overflow-hidden rounded-xl border border-border-card bg-secondary-bg p-4 transition-colors @lg:p-5 @4xl:flex-row @4xl:items-center @4xl:gap-6',
            item.post && 'hover:border-border-focus'
          )}
        >
          {item.post && (
            <div className="absolute inset-y-0 right-0 -z-10 w-3/4 opacity-40 mask-l-from-10% mask-l-to-100% @4xl:w-1/2">
              <ActivityArt
                activity={item.post.activity}
                className="h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold break-words text-primary-text">
              {item.post ? (
                <button
                  type="button"
                  onClick={() => go({ page: 'post', id: item.post!.id })}
                  className="cursor-pointer text-left transition-colors after:absolute after:inset-0 after:rounded-xl hover:text-link"
                >
                  {item.post.title}
                </button>
              ) : (
                'Deleted post'
              )}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary-text">
              {item.post && <span>{labels?.[item.post.activity] ?? item.post.activity}</span>}
              <span className="inline-flex items-center gap-1">
                <Icon icon="heroicons:clock" className="h-3.5 w-3.5" />
                {item.ended_at === null ? (
                  'Still open'
                ) : (
                  <span>
                    Ended <LiveRelative at={item.ended_at} />
                  </span>
                )}
              </span>
            </div>
            {item.members.length ? (
              <ul aria-label="Players" className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 @lg:flex @lg:flex-wrap @lg:gap-x-8">
                {item.members.map((member) => (
                  <li key={member.id} className="relative z-10 flex min-w-0 items-center gap-3">
                    <AvatarButton user={withPresence(member)} className="h-10 w-10" />
                    <div className="min-w-0">
                      <UserLink user={withPresence(member)} className="block truncate text-sm font-medium" />
                      <button
                        type="button"
                        aria-label={`Message ${lfgName(member)}`}
                        onClick={() => onMessageUser(member.id)}
                        className="cursor-pointer text-xs font-medium text-link transition-colors hover:text-link-hover hover:underline"
                      >
                        Message
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-secondary-text">Nobody else was in this group with you.</p>
            )}
          </div>
          {item.in_chat && (
            <OpenChatButton groupId={item.group_id} closed={item.ended_at !== null} className="relative z-10 self-start @4xl:shrink-0 @4xl:self-center" />
          )}
        </article>
      ))}
      {history.data.total_pages > 1 && <Pagination count={history.data.total_pages} page={page} onChange={setPage} />}
    </div>
  )
}

function RatingGroup({
  title,
  tags,
  selected,
  disabled,
  onToggle
}: {
  title: string
  tags: RatingTag[]
  selected: string[]
  disabled: boolean
  onToggle: (value: string) => void
}): React.JSX.Element | null {
  if (!tags.length) return null
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-secondary-text">{title}</legend>
      <div className={cn('grid grid-cols-2 gap-2', tags.length > 2 && '@3xl:grid-cols-4')}>
        {tags.map((tag) => {
          const on = selected.includes(tag.value)
          return (
            <button
              key={tag.value}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onToggle(tag.value)}
              className={cn(
                'flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-xl border px-3 text-left text-sm font-medium text-primary-text transition-colors disabled:cursor-not-allowed',
                !on && 'border-border-card bg-tertiary-bg enabled:hover:border-border-focus disabled:opacity-50',
                on && (tag.positive ? 'border-status-success bg-status-success/15' : 'border-status-error bg-status-error/15')
              )}
            >
              <Icon icon={tag.positive ? 'heroicons:hand-thumb-up' : 'heroicons:hand-thumb-down'} className="h-5 w-5 text-secondary-text" />
              <span className="min-w-0 flex-1">{tag.label}</span>
              {on && <Icon icon="heroicons:check" className="h-5 w-5" />}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function RatePanel({
  teammate,
  tags,
  onSaved,
  onSkip
}: {
  teammate: LfgTeammate
  tags: RatingTag[]
  onSaved: (tags: string[]) => void
  onSkip?: () => void
}): React.JSX.Element {
  const { token, refresh } = useLfg()
  const [picked, setPicked] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const rated = teammate.tags.length > 0
  const selected = rated ? teammate.tags : picked
  const toggle = (value: string): void =>
    setPicked((current) => (current.includes(value) ? current.filter((tag) => tag !== value) : [...current, value]))

  const save = async (): Promise<void> => {
    if (!token) return
    setSaving(true)
    try {
      await lfgApi.rate(token, teammate.user.id, selected)
      showToast('Rating saved')
      onSaved(selected)
    } catch (error) {
      showLfgError(error)
      if (lfgErrorCode(error) === 'already_rated') refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-w-0 rounded-2xl border border-border-card bg-secondary-bg p-4 @lg:p-6">
      <div className="mb-6 flex items-center gap-4">
        <AvatarButton user={teammate.user} className="h-14 w-14" />
        <div className="min-w-0">
          <h2 className="text-xl font-semibold break-words text-primary-text">
            {rated ? 'You rated ' : 'How was playing with '}
            <UserLink user={teammate.user} />
            {!rated && '?'}
          </h2>
          <p className="mt-1 text-sm text-secondary-text">
            {rated ? (
              "Ratings can't be changed once they're saved."
            ) : (
              <>
                Pick everything that fits. Rating closes <LiveRelative at={teammate.can_rate_until} />.
              </>
            )}
          </p>
        </div>
      </div>
      <div className="space-y-5">
        <RatingGroup title="What went well" tags={tags.filter((tag) => tag.positive)} selected={selected} disabled={saving || rated} onToggle={toggle} />
        <RatingGroup title="What went wrong" tags={tags.filter((tag) => !tag.positive)} selected={selected} disabled={saving || rated} onToggle={toggle} />
      </div>
      {(!rated || onSkip) && (
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {!rated && <p className="mr-auto text-sm text-secondary-text">You can&apos;t change a rating after you save it.</p>}
          {onSkip && (
            <Button variant={rated ? 'default' : 'ghost'} disabled={saving} onClick={onSkip}>
              {rated ? 'Next teammate' : 'Skip'}
            </Button>
          )}
          {!rated && (
            <Button disabled={!selected.length || saving} onClick={() => void save()}>
              {saving ? 'Saving...' : 'Save rating'}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function RateTeammates(): React.JSX.Element {
  const { token, teammates: data, setTeammates, go } = useLfg()
  const [currentId, setCurrentId] = useState<string | null>(null)
  const back = (
    <Button size="sm" variant="ghost" className="-ml-2 mb-4" onClick={() => go({ page: 'list' })}>
      <Icon icon="heroicons:arrow-left" />
      Looking for Group
    </Button>
  )
  const header = (
    <div className="mb-6">
      <h1 className="mb-2 text-3xl font-bold text-primary-text">Rate your teammates</h1>
      <p className="text-secondary-text">Ratings help other players know who they&apos;re playing with.</p>
    </div>
  )
  if (!token) {
    return (
      <>
        {back}
        <LfgNotice title="Log in to rate your teammates" />
      </>
    )
  }
  if (!data) {
    return (
      <>
        {back}
        {header}
        <Skeleton className="h-96 w-full rounded-2xl" />
      </>
    )
  }
  const { teammates, tags } = data
  if (!teammates.length) {
    return (
      <>
        {back}
        {header}
        <LfgNotice title="No teammates to rate yet">Players show up here after 15 minutes in a group together.</LfgNotice>
      </>
    )
  }
  const current = teammates.find((item) => item.user.id === currentId) ?? teammates.find((item) => !item.tags.length) ?? teammates[0]
  const index = teammates.indexOf(current)
  const upcoming = [...teammates.slice(index + 1), ...teammates.slice(0, index)].find((item) => !item.tags.length)
  return (
    <>
      {back}
      {header}
      <div className="space-y-4">
        {teammates.length > 1 && (
          <div className="min-w-0">
            <p className="mb-2 text-sm text-secondary-text">
              {teammates.filter((item) => item.tags.length).length} of {teammates.length} rated
            </p>
            <ul className="grid max-h-60 grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-2 overflow-y-auto">
              {teammates.map((item) => (
                <li key={item.user.id} className="min-w-0">
                  <button
                    type="button"
                    aria-current={item === current ? 'true' : undefined}
                    onClick={() => setCurrentId(item.user.id)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 rounded-xl border p-2.5 text-left text-sm font-medium text-primary-text transition-colors',
                      item === current ? 'border-button-info bg-button-info/15' : 'border-border-card bg-secondary-bg hover:border-border-focus'
                    )}
                  >
                    <LfgAvatar user={item.user} className="h-8 w-8" />
                    <span className="min-w-0 flex-1 truncate">{lfgName(item.user)}</span>
                    {item.tags.length > 0 && <Icon icon="heroicons:check" className="h-4 w-4 text-secondary-text" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <RatePanel
          key={current.user.id}
          teammate={current}
          tags={tags}
          onSkip={upcoming ? () => setCurrentId(upcoming.user.id) : undefined}
          onSaved={(saved) => {
            setTeammates({
              ...data,
              teammates: data.teammates.map((item) => (item.user.id === current.user.id ? { ...item, tags: saved } : item))
            })
            setCurrentId((selected) => (selected && selected !== current.user.id ? selected : (upcoming ?? current).user.id))
          }}
        />
      </div>
    </>
  )
}

const HEADINGS = {
  browse: ['Looking for Group', 'Find players for robberies, private servers and more, then chat and find servers together.'],
  groups: ['My groups', 'Your open post, the groups you joined and the requests you sent.'],
  history: ['History', 'Groups you hosted or joined before.']
} as const

function LfgHome(): React.JSX.Element {
  const { token, tab, setTab, draft, setDraft, newPost } = useLfg()

  return (
    <>
      <div className="mb-6">
        <h1 className="mb-2 text-2xl font-bold text-primary-text @3xl:text-3xl">{HEADINGS[tab][0]}</h1>
        <p className="text-secondary-text">{HEADINGS[tab][1]}</p>
      </div>
      {tab === 'browse' ? (
        <BrowsePosts
          draft={draft}
          onDraft={(patch) => setDraft((current) => current && { ...current, ...patch })}
          onNewPost={newPost}
          onDiscard={() => setDraft(null)}
        />
      ) : !token ? (
        <LfgNotice title="Log in to see this" action={<Button onClick={() => void window.api.openExternal(`${WEBSITE}/lfg`)}>Open website</Button>}>
          Log in to the app to see your groups.
        </LfgNotice>
      ) : tab === 'history' ? (
        <GroupHistory onBrowse={() => setTab('browse')} />
      ) : (
        <MyGroups
          onCreate={() => newPost()}
          onBrowse={() => setTab('browse')}
        />
      )}
    </>
  )
}

export function LfgScreen(): React.JSX.Element {
  const { route } = useLfg()
  const scrollRef = useRef<HTMLDivElement>(null)
  const routeKey = route.page === 'post' ? `post-${route.id}` : route.page
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [routeKey])
  return (
    <div ref={scrollRef} className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-7xl px-5 py-6">
        {route.page === 'post' ? <LfgPostDetails key={route.id} id={route.id} /> : route.page === 'rate' ? <RateTeammates /> : <LfgHome />}
      </div>
    </div>
  )
}
