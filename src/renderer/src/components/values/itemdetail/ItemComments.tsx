import { useEffect, useMemo, useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { useAuth } from '@renderer/contexts/AuthContext'
import { useCurrentUser } from '@renderer/hooks/useCurrentUser'
import { commentsApi } from '@renderer/lib/commentsApi'
import { showToast } from '@renderer/lib/toast'
import { cn } from '@renderer/lib/utils'
import { CommentItem, CommentsContext, Composer, commentUserFrom, useCommentImages } from '@renderer/components/comments/CommentItem'
import { ChatBubbleIcon, ChevronDownIcon, InfoIcon } from '@renderer/components/ui/inline-icons'
import type { Comment, CommentsPage, CommentSort, CommentSortGroup } from '@shared/comment'

const FALLBACK_SORTS: CommentSortGroup[] = [
  {
    group: 'Date',
    sorts: [
      { value: 'newest', label: 'Newest First' },
      { value: 'oldest', label: 'Oldest First' }
    ]
  },
  { group: 'Activity', sorts: [{ value: 'activity', label: 'Recent Activity' }] }
]
let sortsRequest: Promise<CommentSortGroup[]> | null = null
function useSortGroups(): CommentSortGroup[] {
  const [groups, setGroups] = useState(FALLBACK_SORTS)
  useEffect(() => {
    sortsRequest ??= commentsApi
      .sorts()
      .then((list) => (Array.isArray(list) && list.some((g) => g.sorts?.length) ? list : FALLBACK_SORTS))
      .catch(() => {
        sortsRequest = null
        return FALLBACK_SORTS
      })
    let alive = true
    void sortsRequest.then((list) => alive && setGroups(list))
    return () => {
      alive = false
    }
  }, [])
  return groups
}

const RAW_TITLE_TYPES = new Set(['inventory', 'user', 'lfg', 'tradev2', 'changelog', 'season', 'vsuggestion'])

function SortMenu({ groups, value, onChange }: { groups: CommentSortGroup[]; value: CommentSort; onChange: (value: CommentSort) => void }): React.JSX.Element {
  const label = groups.flatMap((g) => g.sorts).find((s) => s.value === value)?.label ?? 'Newest First'
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Sort comments"
          className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-card bg-tertiary-bg px-3 py-2 text-xs text-primary-text transition-colors hover:border-border-focus focus:outline-none"
        >
          <span className="text-secondary-text">Sort:</span>
          <span className="font-medium">{label}</span>
          <ChevronDownIcon className="h-4 w-4 text-secondary-text" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-(--radix-dropdown-menu-trigger-width) min-w-44 rounded-xl border border-border-card bg-secondary-bg p-1 text-primary-text">
        {groups.map((group) => (
          <div key={group.group}>
            <DropdownMenuLabel className="px-3 py-1 text-xs font-normal tracking-widest text-secondary-text uppercase">{group.group}</DropdownMenuLabel>
            {group.sorts.map((sort) => (
              <DropdownMenuItem
                key={sort.value}
                onSelect={() => onChange(sort.value)}
                className={cn('cursor-pointer rounded-lg px-3 py-2 text-sm focus:bg-quaternary-bg focus:text-primary-text', sort.value === value && 'bg-quaternary-bg font-medium')}
              >
                {sort.label}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const SUBJECT: Record<string, string> = { inventory: 'inventory', lfg: 'post', changelog: 'changelog', season: 'season', tradev2: 'trade ad' }

function Skeletons(): React.JSX.Element {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3 px-2 py-1">
          <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-tertiary-bg" />
          <div className="flex-1 space-y-2 pt-1.5">
            <div className="h-4 w-32 animate-pulse rounded bg-tertiary-bg" />
            <div className="h-3 w-20 animate-pulse rounded bg-tertiary-bg" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-tertiary-bg" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function Comments({
  itemId,
  itemType,
  title,
  link,
  className,
  subtitle
}: {
  itemId: number
  itemType: string
  title?: string
  link?: string
  className?: string
  subtitle?: string
}): React.JSX.Element {
  const { token } = useAuth()
  const { user } = useCurrentUser()
  const [sort, setSort] = useState<CommentSort>('newest')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<CommentsPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState('')
  const [posting, setPosting] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const sortGroups = useSortGroups()
  const images = useCommentImages()

  const changeSort = (next: CommentSort): void => {
    setSort(next)
    setPage(1)
    setData(null)
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(false)
    commentsApi
      .list(itemId, itemType, page, sort)
      .then((result) => {
        if (cancelled) return
        setData((prev) => (page === 1 || !prev ? result : { ...result, items: [...prev.items, ...result.items] }))
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [itemId, itemType, page, sort, attempt])

  const patchTop = (id: number, update: (comment: Comment) => Comment | null): void =>
    setData((prev) => {
      if (!prev) return prev
      const items = prev.items.flatMap((c) => {
        if (c.id !== id) return [c]
        const next = update(c)
        return next ? [next] : []
      })
      return { ...prev, items, total: prev.total - (prev.items.length - items.length) }
    })

  const post = async (): Promise<void> => {
    const content = draft.trim()
    const urls = images.urls
    if ((!content && !urls.length) || images.uploading || !token || !user) return
    setPosting(true)
    try {
      const result = await commentsApi.post(token, itemId, itemType, content, null, urls)
      const comment: Comment = {
        id: result.id,
        content,
        date: Math.floor(Date.now() / 1000),
        item_id: itemId,
        item_type: itemType,
        edited_at: null,
        parent_id: null,
        reply_to_id: null,
        user: commentUserFrom(user),
        reactions: {},
        replies: [],
        images: urls
      }
      setData((prev) => (prev ? { ...prev, items: [comment, ...prev.items], total: prev.total + 1 } : prev))
      setDraft('')
      images.clear()
      setExpanded(false)
    } catch {
      showToast("Couldn't post your comment")
    } finally {
      setPosting(false)
    }
  }

  const total = data?.total ?? 0
  const context = useMemo(() => ({ itemType, link }), [itemType, link])

  return (
    <CommentsContext.Provider value={context}>
      <section className={className}>
        <div className="rounded-lg border border-border-card bg-secondary-bg p-2 @xl:p-3">
          <div className="flex flex-col gap-4">
            <div className="@container">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2">
                <h2 className="col-span-2 min-w-0 text-lg font-bold tracking-tight wrap-break-word text-primary-text @xl:col-span-1 @xl:text-xl">
                  {data ? total.toLocaleString() : <span className="inline-block h-5 w-8 animate-pulse rounded bg-tertiary-bg align-middle" />} {data && total === 1 ? 'Comment' : 'Comments'}
                  {title && (
                    <>
                      {' '}
                      for {title}
                      {!RAW_TITLE_TYPES.has(itemType) && subtitle && <span className="text-secondary-text"> ({subtitle})</span>}
                    </>
                  )}
                </h2>
                <p className="flex items-start gap-1 text-xs text-secondary-text @xl:order-2 @xl:col-span-2">
                  <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>Comments are user-submitted and unverified.</span>
                </p>
                <div className="justify-self-end @xl:order-1">
                  <SortMenu groups={sortGroups} value={sort} onChange={changeSort} />
                </div>
              </div>
            </div>

            {expanded && token ? (
              <Composer
                value={draft}
                onChange={setDraft}
                onSubmit={() => void post()}
                onCancel={() => {
                  setExpanded(false)
                  setDraft('')
                  images.clear()
                }}
                busy={posting}
                rows={4}
                placeholder="Write a comment..."
                action="post"
                busyLabel="Posting..."
                images={images}
              />
            ) : (
              <button
                type="button"
                disabled={!token}
                onClick={() => setExpanded(true)}
                className="w-full cursor-text rounded-lg border border-border-card px-4 py-3 text-left text-secondary-text transition-colors hover:border-button-info disabled:cursor-not-allowed"
              >
                {token ? 'Write a comment...' : 'Log in to leave a comment...'}
              </button>
            )}

            {error && !data ? (
              <div className="flex flex-col items-center gap-3 py-8">
                <p className="text-sm text-secondary-text">Could not load comments. Please try again.</p>
                <Button onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
              </div>
            ) : !data ? (
              <Skeletons />
            ) : data.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="relative mb-6">
                  <div className="absolute inset-0 rounded-full bg-linear-to-r from-border-focus/20 to-button-info-hover/20 blur-xl" />
                  <div className="relative rounded-full border border-border-focus/30 bg-secondary-bg p-4">
                    <ChatBubbleIcon className="h-10 w-10 text-border-focus" />
                  </div>
                </div>
                <h3 className="mb-2 text-xl font-semibold text-primary-text">No comments yet</h3>
                <p className="max-w-md leading-relaxed text-secondary-text">Be the first to share your thoughts on this {SUBJECT[itemType] ?? 'item'}!</p>
              </div>
            ) : (
              <div className="flex flex-col">
                <div className="flex flex-col space-y-2">
                  {data.items.map((comment) => (
                    <CommentItem
                      key={comment.id}
                      comment={comment}
                      onChanged={(updated) => patchTop(comment.id, () => updated)}
                      onReplyChanged={(replyId, updated) =>
                        patchTop(comment.id, (c) => ({
                          ...c,
                          replies: updated ? (c.replies ?? []).map((r) => (r.id === replyId ? updated : r)) : (c.replies ?? []).filter((r) => r.id !== replyId)
                        }))
                      }
                      onReplyPosted={(reply) => patchTop(comment.id, (c) => ({ ...c, replies: [...(c.replies ?? []), reply] }))}
                    />
                  ))}
                </div>
                {page < data.total_pages && (
                  <div className="mt-6 mb-2 flex justify-center">
                    <Button disabled={loading} onClick={() => setPage((p) => p + 1)}>
                      {loading ? 'Loading more...' : 'Load more comments'}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </CommentsContext.Provider>
  )
}
