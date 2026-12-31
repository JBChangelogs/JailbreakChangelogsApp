import { Comments } from '@renderer/components/values/itemdetail/ItemComments'
import { useId, useState } from 'react'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip as ChartTooltip } from 'recharts'
import { showToast } from '@renderer/lib/toast'
import { cn } from '@renderer/lib/utils'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import {
  LFG_DESCRIPTION_MAX,
  LFG_MAX_TAGS,
  LFG_NOTE_MAX,
  LFG_SIZES,
  LFG_TITLE_MAX,
  LFG_TITLE_MIN,
  OWN_SERVER,
  lfgApi,
  lfgErrorCode,
  lfgErrorMessage,
  lfgErrorStatus,
  lfgName,
  tagGroupsFor,
  type LfgPost,
  type LfgRatings
} from '@renderer/lib/lfgApi'
import {
  AvatarButton,
  Icon,
  LFG_DESCRIPTION,
  LFG_TITLE,
  LfgAvatar,
  LfgNotice,
  LfgPostMeta,
  LfgSelect,
  LfgTags,
  LfgUserRow,
  LiveRelative,
  PANEL,
  PlayersSection,
  RatingTags,
  Skeleton,
  TagPicker,
  UserLink,
  WEBSITE,
  lfgFieldClass,
  lfgMembers,
  showLfgError,
  useLfg,
  useLoad,
  usePresence
} from './LfgParts'

const POLL_MS = 60_000

function JoinRequests({ postId, onChange }: { postId: number; onChange: () => void }): React.JSX.Element {
  const { token } = useLfg()
  const query = useLoad(token ? () => lfgApi.requests(token, postId) : null, [token, postId], POLL_MS)
  const withPresence = usePresence(query.data?.map((item) => item.user) ?? [])
  const [deciding, setDeciding] = useState<string | null>(null)

  const decide = async (userId: string, decision: 'accept' | 'deny'): Promise<void> => {
    if (!token) return
    setDeciding(userId)
    try {
      await lfgApi.decide(token, postId, userId, decision)
      showToast(decision === 'accept' ? 'Added to your group chat' : 'Request denied')
    } catch (error) {
      showLfgError(error)
    } finally {
      setDeciding(null)
      query.reload()
      onChange()
    }
  }

  return (
    <section className={PANEL}>
      <h2 className="text-lg font-semibold text-primary-text">Join requests{query.data?.length ? ` (${query.data.length})` : ''}</h2>
      {query.data === undefined && !query.error ? (
        <Skeleton className="h-20 w-full rounded-lg" />
      ) : query.error ? (
        <p role="alert" className="text-sm text-status-error">
          {lfgErrorMessage(query.error)}
        </p>
      ) : !query.data?.length ? (
        <div className="flex flex-col items-center py-4 text-center">
          <div className="mb-3 rounded-full bg-tertiary-bg p-3">
            <Icon icon="heroicons:user-plus" className="h-6 w-6 text-secondary-text" />
          </div>
          <p className="text-sm font-medium text-primary-text">No requests yet</p>
          <p className="mt-1 text-sm text-secondary-text">You&apos;ll get a notification when someone asks to join.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border-card">
          {query.data.map((item) => (
            <li key={item.user.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <LfgUserRow user={withPresence(item.user)} />
                <span className="shrink-0 text-xs text-tertiary-text">
                  <LiveRelative at={item.created_at} />
                </span>
              </div>
              <RatingTags ratings={item.ratings} />
              {item.note && <p className="text-sm break-words text-secondary-text">{item.note}</p>}
              <div className="flex gap-2">
                <Button size="sm" disabled={deciding !== null} onClick={() => void decide(item.user.id, 'accept')}>
                  Accept
                </Button>
                <Button size="sm" variant="secondary" disabled={deciding !== null} onClick={() => void decide(item.user.id, 'deny')}>
                  Deny
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function GroupChatCard({ post, isOwner }: { post: LfgPost; isOwner: boolean }): React.JSX.Element | null {
  const { token, userId, onOpenGroup } = useLfg()
  const own = useLoad(token && isOwner ? () => lfgApi.myPosts(token) : null, [token, isOwner])
  const requests = useLoad(token && userId && !isOwner ? () => lfgApi.myRequests(token) : null, [token, userId, isOwner])
  const groupId = isOwner
    ? own.data?.find((item) => item.id === post.id)?.group_id
    : requests.data?.find((item) => item.post.id === post.id)?.group_id
  if (!groupId && post.status === 'closed') return null
  return (
    <section className="mt-4 flex flex-col gap-4 rounded-2xl border border-button-info/50 bg-button-info/10 p-5 @lg:flex-row @lg:items-center @lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-button-info text-form-button-text">
          <Icon icon="heroicons:chat-bubble-left-right" className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-primary-text">Group chat</h2>
          <p className="text-sm text-secondary-text">
            {groupId
              ? post.status === 'closed'
                ? 'This chat closed with the post. You can still read it.'
                : 'Talk to your group, find servers with commands and get robbery alerts.'
              : isOwner
                ? 'Your group chat opens when you accept your first player.'
                : 'Players who join can talk, find servers with commands and get robbery alerts.'}
          </p>
        </div>
      </div>
      {groupId && (
        <Button className="w-full shrink-0 @lg:w-auto" onClick={() => onOpenGroup(groupId)}>
          {post.status === 'closed' ? 'View group chat' : 'Open group chat'}
          <Icon icon="heroicons:arrow-right" />
        </Button>
      )}
    </section>
  )
}

function OwnerPanel({
  post,
  editing,
  busy,
  setBusy,
  onEdit,
  onChange,
  onRequestsChange
}: {
  post: LfgPost
  editing: boolean
  busy: boolean
  setBusy: (busy: boolean) => void
  onEdit: () => void
  onChange: (post: LfgPost) => void
  onRequestsChange: () => void
}): React.JSX.Element {
  const { token, refresh } = useLfg()
  const [closing, setClosing] = useState(false)

  const run = async (action: () => Promise<LfgPost>, done: string): Promise<void> => {
    setBusy(true)
    try {
      onChange(await action())
      showToast(done)
      refresh()
    } catch (error) {
      showLfgError(error)
    } finally {
      setBusy(false)
    }
  }

  if (post.status === 'closed') {
    return (
      <section className={PANEL}>
        <p className="text-sm text-secondary-text">Your post is closed.</p>
      </section>
    )
  }
  return (
    <>
      <section className={PANEL}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-primary-text">Your post</h2>
          <Button size="sm" variant="ghost" className="-mr-3 text-status-error!" disabled={busy} onClick={() => setClosing(true)}>
            Close post
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" disabled={busy || editing} onClick={onEdit}>
            <Icon icon="heroicons:pencil-square" />
            {editing ? 'Editing' : 'Edit'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => token && void run(() => lfgApi.bump(token, post.id), 'Post open for 6 more hours')}
          >
            <Icon icon="heroicons:arrow-up" />
            Bump
          </Button>
        </div>
        <p className="text-xs text-secondary-text">
          Bumping keeps your post and group chat open for another 6 hours. You can do it once every 5 minutes.
        </p>
      </section>
      <JoinRequests postId={post.id} onChange={onRequestsChange} />
      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Close post</DialogTitle>
          </DialogHeader>
          <p className="px-5 py-4 text-sm text-secondary-text">
            This also closes your group chat, so nobody can send messages in it. You can&apos;t reopen it.
          </p>
          <div className="flex justify-end gap-2 border-t border-border-primary p-5">
            <Button size="sm" variant="secondary" onClick={() => setClosing(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                setClosing(false)
                if (token) void run(() => lfgApi.close(token, post.id), 'Your post is closed')
              }}
            >
              Close post
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function JoinPanel({ post, onChange }: { post: LfgPost; onChange: () => void }): React.JSX.Element {
  const { token, userId, requireRoblox, refresh } = useLfg()
  const requests = useLoad(token && userId ? () => lfgApi.myRequests(token) : null, [token, userId])
  const mine = requests.data?.find((item) => item.post.id === post.id)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<unknown>, done: string): Promise<void> => {
    setBusy(true)
    try {
      await action()
      setNote('')
      showToast(done)
    } catch (error) {
      showLfgError(error)
    } finally {
      setBusy(false)
      requests.reload()
      onChange()
      refresh()
    }
  }

  if (mine?.group_id) {
    return (
      <section className={PANEL}>
        <p className="text-sm font-medium text-primary-text">You&apos;re in this group.</p>
      </section>
    )
  }
  if (mine?.status === 'pending') {
    return (
      <section className={PANEL}>
        <p className="text-sm font-medium text-primary-text">You asked to join. The owner will accept or deny your request.</p>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => token && void run(() => lfgApi.cancel(token, post.id), 'Request cancelled')}
        >
          Cancel request
        </Button>
      </section>
    )
  }
  if (post.status !== 'open') {
    return (
      <section className={PANEL}>
        <p className="text-sm text-secondary-text">
          {post.status === 'full' ? 'This group is full. It opens again if someone leaves.' : 'This post is closed.'}
        </p>
      </section>
    )
  }
  return (
    <section className={PANEL}>
      <h2 className="text-lg font-semibold text-primary-text">Join this group</h2>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (busy) return
          requireRoblox(() => token && void run(() => lfgApi.join(token, post.id, note.trim()), 'Request sent'))
        }}
      >
        <div>
          <label htmlFor={`lfg-note-${post.id}`} className="mb-1.5 block text-sm text-secondary-text">
            Note for the owner (optional)
          </label>
          <textarea
            id={`lfg-note-${post.id}`}
            rows={3}
            maxLength={LFG_NOTE_MAX}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="I have a mic"
            className={cn(lfgFieldClass, 'resize-none py-2')}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy || (!!userId && requests.data === undefined && !requests.error)}>
          {busy ? 'Sending...' : 'Ask to join'}
        </Button>
      </form>
    </section>
  )
}

type RatingTagCount = LfgRatings['tags'][number]

function RatingsRadar({ ratings }: { ratings: LfgRatings }): React.JSX.Element {
  const { tags, raters, visible } = ratings
  const gradient = useId().replace(/:/g, '')
  const max = Math.max(1, ...tags.map((tag) => tag.count))
  return (
    <div>
      <div className="relative h-72 min-w-0" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={tags} outerRadius="72%">
            <defs>
              <radialGradient id={gradient}>
                <stop offset="0%" stopColor="var(--color-button-info)" stopOpacity={0.15} />
                <stop offset="100%" stopColor="var(--color-button-info)" stopOpacity={0.5} />
              </radialGradient>
            </defs>
            <PolarGrid stroke="var(--color-secondary-text)" strokeOpacity={0.2} fill="var(--color-secondary-text)" fillOpacity={0.04} />
            <PolarRadiusAxis domain={[0, max]} tickCount={5} tick={false} axisLine={false} />
            <PolarAngleAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: visible ? 'var(--color-primary-text)' : 'var(--color-secondary-text)', fontSize: 12, fontWeight: 500 }}
            />
            {visible && (
              <ChartTooltip
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const tag = payload?.[0]?.payload as RatingTagCount | undefined
                  return active && tag ? (
                    <div className="rounded-lg border border-border-card bg-tertiary-bg px-3 py-2 text-xs text-primary-text shadow-lg">
                      <span className="font-semibold tabular-nums">{tag.count}</span> of {raters} picked {tag.label}
                    </div>
                  ) : null
                }}
              />
            )}
            <Radar
              dataKey="count"
              stroke={visible ? 'var(--color-button-info)' : 'none'}
              strokeWidth={2}
              strokeLinejoin="round"
              fill={visible ? `url(#${gradient})` : 'none'}
              fillOpacity={1}
              isAnimationActive={false}
              dot={visible ? { r: 5, fill: 'var(--color-button-info)', stroke: 'var(--color-secondary-bg)', strokeWidth: 2 } : false}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 border-t border-border-card pt-2">
        <Popover>
          <PopoverTrigger className="group -mx-2 flex h-10 w-[calc(100%+1rem)] cursor-pointer items-center justify-between rounded-lg px-2 text-sm font-medium text-primary-text transition-colors hover:bg-quaternary-bg">
            Rating breakdown
            <Icon icon="heroicons:chevron-down" className="h-4 w-4 text-secondary-text transition-transform group-data-[state=open]:rotate-180" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-(--radix-popover-trigger-width) max-w-96 p-4">
            <dl className="space-y-3 text-sm">
              {tags.map((tag) => (
                <div key={tag.value}>
                  <div className="mb-1.5 flex items-center gap-2">
                    <Icon icon={tag.positive ? 'heroicons:hand-thumb-up' : 'heroicons:hand-thumb-down'} className="h-4 w-4 text-secondary-text" />
                    <dt className="min-w-0 flex-1 truncate font-medium text-primary-text">{tag.label}</dt>
                    <dd className="text-secondary-text tabular-nums">
                      {visible && raters > 0 ? `${Math.round((tag.count / raters) * 100)}%` : '–'}
                    </dd>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-quaternary-bg">
                    {visible && raters > 0 && (
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, (tag.count / raters) * 100)}%`,
                          backgroundColor: tag.positive === false ? 'var(--color-status-error)' : 'var(--color-button-info)'
                        }}
                      />
                    )}
                  </div>
                </div>
              ))}
            </dl>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  )
}

function RatingsSummary({ ratings }: { ratings?: LfgRatings }): React.JSX.Element {
  return (
    <>
      <p className="mt-1 mb-4 text-sm text-secondary-text">
        {ratings?.visible ? `From ${ratings.raters} players they were in a group with.` : 'Not enough ratings yet'}
      </p>
      {!!ratings?.tags.length && <RatingsRadar ratings={ratings} />}
    </>
  )
}

function PlayerRatings({ post }: { post: LfgPost }): React.JSX.Element {
  const { token } = useLfg()
  const [selectedId, setSelectedId] = useState<string>()
  const members = lfgMembers(post, post.user)
  const player = members.find(({ id }) => id === selectedId) ?? post.user
  const isOwner = player.id === post.user.id
  const query = useLoad(isOwner ? null : () => lfgApi.ratings(token, player.id), [player.id, isOwner])
  return (
    <section className="rounded-2xl border border-border-card bg-secondary-bg p-5">
      {members.length > 1 && (
        <div role="group" aria-label="Show ratings for" className="mb-4 flex flex-wrap gap-2.5">
          {members.map((member) => (
            <Tooltip key={member.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={lfgName(member)}
                  aria-pressed={member.id === player.id}
                  onClick={() => setSelectedId(member.id)}
                  className="cursor-pointer rounded-full opacity-60 ring-offset-2 ring-offset-secondary-bg transition-opacity hover:opacity-100 aria-pressed:opacity-100 aria-pressed:ring-2 aria-pressed:ring-button-info"
                >
                  <LfgAvatar user={member} className="h-9 w-9" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{lfgName(member)}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      )}
      <h2 className="truncate text-lg font-semibold text-primary-text">
        {player.id ? (
          <>
            <UserLink user={player} />
            &apos;s ratings
          </>
        ) : (
          "Owner's ratings"
        )}
      </h2>
      {isOwner ? (
        <RatingsSummary ratings={post.ratings} />
      ) : query.data === undefined && !query.error ? (
        <Skeleton className="mt-1 h-80 w-full rounded-lg" />
      ) : query.error ? (
        <div className="mt-1 space-y-3">
          <p role="alert" className="text-sm text-status-error">
            {lfgErrorMessage(query.error)}
          </p>
          <Button size="sm" variant="secondary" onClick={query.reload}>
            Retry
          </Button>
        </div>
      ) : (
        <RatingsSummary ratings={query.data} />
      )}
    </section>
  )
}

function ReportPostButton({ postId, className }: { postId: number; className?: string }): React.JSX.Element {
  const { token } = useLfg()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [sending, setSending] = useState(false)
  const close = (): void => {
    setOpen(false)
    setReason('')
  }
  const submit = async (): Promise<void> => {
    if (!token || !reason.trim()) return
    setSending(true)
    try {
      await lfgApi.report(token, postId, reason.trim())
      showToast('Report submitted')
      close()
    } catch (error) {
      showLfgError(error)
      if (lfgErrorCode(error) === 'report_exists') close()
    } finally {
      setSending(false)
    }
  }
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className={className}
        onClick={() => (token ? setOpen(true) : showToast('Log in to report posts.'))}
      >
        <Icon icon="heroicons:flag" />
        Report post
      </Button>
      <Dialog open={open} onOpenChange={(next) => !next && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Report Looking for Group Post</DialogTitle>
          </DialogHeader>
          <div className="px-5 py-4">
            <label className="mb-1.5 block text-sm text-secondary-text">Why are you reporting this post?</label>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={4}
              maxLength={500}
              className={cn(lfgFieldClass, 'resize-none py-2')}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-border-primary p-5">
            <Button size="sm" variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button size="sm" disabled={sending || !reason.trim()} onClick={() => void submit()}>
              {sending ? 'Submitting...' : 'Submit report'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

const INLINE_FIELD =
  '-mx-2 w-[calc(100%+1rem)] [field-sizing:content] resize-none overflow-hidden rounded-md bg-tertiary-bg px-2 ring-1 ring-border-card outline-none transition-shadow placeholder:text-secondary-text focus:ring-button-info'
const LARGEST = Math.max(...LFG_SIZES)

function LfgPostEditor({
  post,
  busy,
  setBusy,
  onClose,
  onSaved
}: {
  post: LfgPost
  busy: boolean
  setBusy: (busy: boolean) => void
  onClose: () => void
  onSaved: (post: LfgPost) => void
}): React.JSX.Element {
  const { token, options, refresh } = useLfg()
  const [activity, setActivity] = useState(post.activity)
  const [title, setTitle] = useState(post.title)
  const [description, setDescription] = useState(post.description)
  const [tags, setTags] = useState(post.tags)
  const [draftSize, setSize] = useState(post.max_members)
  const [saving, setSaving] = useState(false)
  const tagGroups = tagGroupsFor(activity, options?.tagGroups ?? [])
  const smallest = Math.max(LFG_SIZES[0], post.member_count)
  const size = Math.max(draftSize, smallest)
  const tooShort = title.trim().length < LFG_TITLE_MIN

  const changeActivity = (value: string): void => {
    setActivity(value)
    const allowed = tagGroupsFor(value, options?.tagGroups ?? []).flatMap((group) => group.tags.map((tag) => tag.value))
    setTags((current) => current.filter((tag) => allowed.includes(tag)))
  }

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (busy || tooShort || !token) return
    setSaving(true)
    setBusy(true)
    try {
      const saved = await lfgApi.update(token, post.id, {
        activity,
        title: title.trim(),
        description: description.trim(),
        tags,
        max_members: size
      })
      showToast('Post updated')
      refresh()
      onSaved(saved)
    } catch (error) {
      showLfgError(error)
      setSaving(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      aria-label="Edit post"
      noValidate
      onSubmit={(event) => void submit(event)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && !saving) onClose()
      }}
      className="space-y-5 rounded-2xl border border-button-info bg-secondary-bg p-5 @lg:p-6"
    >
      <LfgPostMeta post={post} hideStatus>
        <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy || tooShort || !options}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </LfgPostMeta>
      <div className="flex items-start gap-4">
        {post.user?.id && <AvatarButton user={post.user} className="h-14 w-14" />}
        <div className="min-w-0 flex-1">
          <textarea
            aria-label="Title"
            autoFocus
            onFocus={({ currentTarget }) => currentTarget.setSelectionRange(title.length, title.length)}
            rows={1}
            maxLength={LFG_TITLE_MAX}
            value={title}
            onChange={(event) => setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }}
            placeholder="Title"
            className={cn(LFG_TITLE, INLINE_FIELD)}
          />
          <div className="mt-1 flex h-5 items-center gap-2 text-sm font-medium text-primary-text">
            <span className="truncate">{post.user?.id ? <UserLink user={post.user} /> : 'Unknown user'}</span>
            <LfgSelect
              aria-label="Activity"
              value={activity}
              options={(options?.activities ?? []).filter(({ value }) => value !== OWN_SERVER || post.activity === OWN_SERVER)}
              onChange={changeActivity}
              className="h-5 w-auto shrink-0 gap-1 border-0 bg-transparent px-0"
            />
          </div>
        </div>
      </div>
      <div className="flow-root">
        <textarea
          aria-label="Description"
          rows={1}
          maxLength={LFG_DESCRIPTION_MAX}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Add a description"
          className={cn(LFG_DESCRIPTION, INLINE_FIELD, '-my-1 py-1')}
        />
      </div>
      <TagPicker groups={tagGroups} labels={options?.labels} selected={tags} onChange={setTags} max={LFG_MAX_TAGS} />
      <PlayersSection post={post} size={size}>
        <div className="flex items-center gap-2">
          <span className="text-sm text-secondary-text">Group size</span>
          <LfgSelect
            aria-label="Group size"
            value={String(size)}
            options={Array.from({ length: LARGEST - smallest + 1 }, (_, index) => {
              const count = smallest + index
              return { value: String(count), label: `${count} players` }
            })}
            onChange={(value) => setSize(Number(value))}
            className="h-8 w-auto text-xs"
          />
        </div>
      </PlayersSection>
    </form>
  )
}

export function LfgPostDetails({ id }: { id: number }): React.JSX.Element {
  const { token, userId, options, go } = useLfg()
  const query = useLoad(
    () => lfgApi.get(token, id),
    [token, id],
    POLL_MS
  )
  const withPresence = usePresence(query.data ? [query.data.user, ...(query.data.members ?? [])] : [])
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [requestsVersion, setRequestsVersion] = useState(0)

  const back = (
    <Button size="sm" variant="ghost" className="-ml-2 mb-4" onClick={() => go({ page: 'list' })}>
      <Icon icon="heroicons:arrow-left" />
      Looking for Group
    </Button>
  )

  if (query.error && lfgErrorStatus(query.error) === 404) {
    return (
      <>
        {back}
        <LfgNotice title="Post unavailable" action={<Button onClick={() => go({ page: 'list' })}>Browse posts</Button>}>
          This post was removed.
        </LfgNotice>
      </>
    )
  }
  if (!query.data) {
    return (
      <>
        {back}
        {query.error ? (
          <LfgNotice
            title="Couldn't load this"
            action={
              <Button variant="secondary" onClick={query.reload}>
                Retry
              </Button>
            }
          >
            {lfgErrorMessage(query.error)}
          </LfgNotice>
        ) : (
          <Skeleton className="h-96 w-full rounded-2xl" />
        )}
      </>
    )
  }

  const post: LfgPost = {
    ...query.data,
    user: withPresence(query.data.user),
    members: query.data.members?.map(withPresence)
  }
  const isOwner = !!userId && String(post.user?.id) === userId
  const canReport = !isOwner
  const canEdit = isOwner && post.status !== 'closed'
  const labels = options?.labels ?? {}
  const spots = Math.max(0, post.max_members - post.member_count)

  const copyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(`${WEBSITE}/lfg/${post.id}`)
      showToast('Link copied')
    } catch {
      showToast("Couldn't copy the link")
    }
  }

  return (
    <>
      {back}
      <div className="grid items-start gap-6 @3xl:grid-cols-[minmax(0,1fr)_20rem] @6xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          {editing && canEdit ? (
            <LfgPostEditor
              post={post}
              busy={busy}
              setBusy={setBusy}
              onClose={() => setEditing(false)}
              onSaved={(saved) => {
                query.setData(saved)
                setEditing(false)
              }}
            />
          ) : (
            <article className="space-y-5 rounded-2xl border border-border-card bg-secondary-bg p-5 @lg:p-6">
              <LfgPostMeta post={post}>
                <Button size="sm" variant="ghost" aria-label="Copy link" onClick={() => void copyLink()}>
                  <Icon icon="heroicons:clipboard" />
                  Copy link
                </Button>
                {canReport && <ReportPostButton postId={post.id} />}
              </LfgPostMeta>
              <div className="flex items-start gap-4">
                {post.user?.id && <AvatarButton user={post.user} className="h-14 w-14" />}
                <div className="min-w-0 flex-1">
                  <h1 className={LFG_TITLE}>{post.title}</h1>
                  <p className="mt-1 text-sm text-secondary-text">
                    {post.user?.id ? <UserLink user={post.user} className="font-medium" /> : 'Unknown user'}
                    {' · '}
                    {labels[post.activity] ?? post.activity}
                  </p>
                </div>
              </div>
              {post.description ? (
                <p className={LFG_DESCRIPTION}>{post.description}</p>
              ) : (
                canEdit && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="block cursor-pointer leading-relaxed text-secondary-text transition-colors hover:text-primary-text"
                  >
                    Add a description
                  </button>
                )
              )}
              {post.tags.length > 0 ? (
                <LfgTags tags={post.tags} labels={labels} />
              ) : (
                canEdit && (
                  <Button size="sm" variant="secondary" className="h-7! rounded-md! px-2! text-xs" onClick={() => setEditing(true)}>
                    <Icon icon="heroicons:plus" />
                    Add tag
                  </Button>
                )
              )}
              <PlayersSection post={post}>
                {post.status !== 'closed' && (
                  <p className="text-sm text-secondary-text">{spots ? `${spots} ${spots === 1 ? 'spot' : 'spots'} open` : 'No spots open'}</p>
                )}
              </PlayersSection>
            </article>
          )}
          <GroupChatCard key={requestsVersion} post={post} isOwner={isOwner} />
          <Comments itemId={post.id} itemType="lfg" title={post.title} link={`${WEBSITE}/lfg/${post.id}`} className="mt-6" />
        </div>
        <aside className="min-w-0 space-y-4">
          {isOwner ? (
            <OwnerPanel
              post={post}
              editing={editing}
              busy={busy}
              setBusy={setBusy}
              onEdit={() => setEditing(true)}
              onChange={query.setData}
              onRequestsChange={() => {
                query.reload()
                setRequestsVersion((v) => v + 1)
              }}
            />
          ) : (
            <JoinPanel
              post={post}
              onChange={() => {
                query.reload()
                setRequestsVersion((v) => v + 1)
              }}
            />
          )}
          {post.server && /^https:\/\//.test(post.server.link) && (
            <Button className="w-full" onClick={() => void window.api.openExternal(post.server!.link)}>
              <Icon icon="heroicons:arrow-top-right-on-square" />
              Join private server
            </Button>
          )}
          <PlayerRatings post={post} />
        </aside>
      </div>
    </>
  )
}
