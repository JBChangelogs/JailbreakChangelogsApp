import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { LinkifiedText } from '@renderer/components/ui/linkified-text'
import { Button } from '@renderer/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@renderer/components/ui/context-menu'
import { EmojiPanel } from '@renderer/components/messages/EmojiPicker'
import { AttachmentTray, ImageIcon, MessageImageGrid, useImageAttachments } from '@renderer/components/messages/MessageImages'
import { UserProfilePopover } from '@renderer/components/user/UserProfilePopover'
import { UserBadges } from '@renderer/components/user/UserBadges'
import { useAuth } from '@renderer/contexts/AuthContext'
import { useCurrentUser } from '@renderer/hooks/useCurrentUser'
import { usePaneActive } from '@renderer/hooks/usePaneActive'
import { commentsApi } from '@renderer/lib/commentsApi'
import { resolveAvatarUrl } from '@renderer/lib/usersApi'
import { showToast } from '@renderer/lib/toast'
import { cn } from '@renderer/lib/utils'
import type { Comment, CommentUser } from '@shared/comment'
import type { UserProfile } from '@shared/user'
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ClipboardIcon,
  EllipsisIcon,
  EmojiAddIcon,
  FaceSmileIcon,
  FlagIcon,
  PencilIcon,
  ReplyIcon,
  TrashIcon,
  TurnDownRightIcon
} from '@renderer/components/ui/inline-icons'

const PREVIEW_REPLIES = 3
const EDIT_WINDOW_S = 3600
const MAX_VISIBLE_LINES = 5
const MAX_VISIBLE_CHARS = 500
const FALLBACK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥']
const ROBLOX_CONTEXTS = new Set(['tradev2', 'inventory', 'vsuggestion', 'lfg'])
const DANGER = 'text-button-danger focus:bg-button-danger/10 focus:text-button-danger'
const IMAGE_LIMITS: Record<number, number> = { 1: 1, 2: 2, 3: 4 }
const COMMENT_IMAGE_PREFIX = 'https://uploads.jailbreakchangelogs.com/comment-images/'
const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/gif'

export type CommentImages = ReturnType<typeof useCommentImages>

export function useCommentImages(): ReturnType<typeof useImageAttachments> & { limit: number } {
  const { token } = useAuth()
  const { user } = useCurrentUser()
  const limit = IMAGE_LIMITS[user?.premiumtype ?? 0] ?? 0
  const attachments = useImageAttachments(token, { limit, upload: commentsApi.uploadImage, limitNotice: `You can attach up to ${limit} ${limit === 1 ? 'image' : 'images'} per comment` })
  return { ...attachments, limit }
}

function CommentImageGrid({ images }: { images?: string[] }): React.JSX.Element | null {
  const urls = [...new Set((images ?? []).filter((url) => url.startsWith(COMMENT_IMAGE_PREFIX)))]
  return urls.length ? <MessageImageGrid urls={urls} /> : null
}

interface CommentsContextValue {
  itemType: string
  link?: string
}
export const CommentsContext = createContext<CommentsContextValue>({ itemType: 'item' })

const seconds = (value: number | string | null | undefined): number | null => (value == null || value === '' ? null : Number(value))

export function formatRelative(timestamp: number): string {
  const diff = Math.floor(Date.now() / 1000 - timestamp)
  const abs = Math.abs(diff)
  const units: [string, number][] = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1]
  ]
  for (const [unit, size] of units) {
    const count = Math.floor(abs / size)
    if (count >= 1) return diff < 0 ? `in ${count} ${unit}${count === 1 ? '' : 's'}` : `${count} ${unit}${count === 1 ? '' : 's'} ago`
  }
  return diff < 0 ? 'in a moment' : 'just now'
}

function formatCustomDate(timestamp: number): string {
  const date = new Date(timestamp * 1000)
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long' })
  const month = date.toLocaleDateString('en-US', { month: 'long' })
  const hours = date.getHours()
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${weekday} ${date.getDate()} ${month} ${date.getFullYear()} at ${hours % 12 === 0 ? 12 : hours % 12}:${minutes} ${hours >= 12 ? 'PM' : 'AM'}`
}

function useTick(ms: number): void {
  const [, setTick] = useState(0)
  const active = usePaneActive()
  useEffect(() => {
    if (!active) return undefined
    const timer = setInterval(() => setTick((n) => n + 1), ms)
    return () => clearInterval(timer)
  }, [active, ms])
}

export function useCommentIdentity(): { roblox: boolean; name: (user: CommentUser) => string; avatar: (user: CommentUser) => string | null } {
  const { itemType } = useContext(CommentsContext)
  const roblox = ROBLOX_CONTEXTS.has(itemType)
  return {
    roblox,
    name: (user) => (roblox ? user.roblox_display_name || user.roblox_username || 'Unknown User' : user.username || 'Unknown User'),
    avatar: (user) => (roblox && user.roblox_avatar ? user.roblox_avatar : user.avatar_url || resolveAvatarUrl(user.id, user.avatar))
  }
}

export function commentUserFrom(user: UserProfile): CommentUser {
  return {
    id: user.id,
    username: user.username,
    global_name: user.name,
    avatar: user.avatar,
    avatar_url: user.avatar_url ?? null,
    roblox_id: user.roblox?.roblox_id ?? null,
    roblox_username: user.roblox?.roblox_username ?? null,
    roblox_display_name: user.roblox?.roblox_display_name ?? null,
    roblox_avatar: user.roblox?.roblox_avatar ?? null,
    premiumtype: user.premiumtype,
    usernumber: user.usernumber,
    flags: user.flags
  }
}

export function CommentAvatar({ user, size }: { user: CommentUser; size: number }): React.JSX.Element {
  const { name, avatar } = useCommentIdentity()
  const [failed, setFailed] = useState<string | null>(null)
  const src = avatar(user)
  const label = name(user)
  return (
    <div
      className={cn('relative shrink-0 overflow-hidden border border-border-card bg-tertiary-bg', user.premiumtype === 3 ? 'rounded-[25%]' : 'rounded-full')}
      style={{ width: size * 4, height: size * 4, minWidth: size * 4, minHeight: size * 4 }}
    >
      {src && src !== failed ? (
        <img src={src} alt={`${label}'s profile picture`} draggable={false} onError={() => setFailed(src)} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-secondary-text">{label.slice(0, 2).toUpperCase()}</div>
      )}
    </div>
  )
}

function AuthorName({ user, className }: { user: CommentUser; className: string }): React.JSX.Element {
  const { name } = useCommentIdentity()
  return (
    <UserProfilePopover userId={user.id}>
      <button type="button" className={cn('cursor-pointer text-left', className)}>
        {name(user)}
      </button>
    </UserProfilePopover>
  )
}

function CommentTimestamp({ date, editedAt }: { date: number | string; editedAt: number | string | null }): React.JSX.Element {
  useTick(30_000)
  const edited = seconds(editedAt)
  const shown = edited ?? seconds(date) ?? 0
  return (
    <span className="mt-0.5 block text-xs text-secondary-text">
      {edited ? 'edited ' : 'posted '}
      <Tooltip delayDuration={500}>
        <TooltipTrigger asChild>
          <span className="inline-block w-fit cursor-help">{formatRelative(shown)}</span>
        </TooltipTrigger>
        <TooltipContent>{formatCustomDate(shown)}</TooltipContent>
      </Tooltip>
    </span>
  )
}

let emojiRequest: Promise<string[]> | null = null
function useReactionEmojis(): string[] {
  const [emojis, setEmojis] = useState(FALLBACK_EMOJIS)
  useEffect(() => {
    emojiRequest ??= fetch('https://api.jailbreakchangelogs.com/v2/emojis/string')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { emojis?: Record<string, string> } | null) => {
        const list = data?.emojis ? Object.values(data.emojis) : []
        return list.length ? list : FALLBACK_EMOJIS
      })
      .catch(() => FALLBACK_EMOJIS)
    let alive = true
    void emojiRequest.then((list) => alive && setEmojis(list))
    return () => {
      alive = false
    }
  }, [])
  return emojis
}

function QuickEmojiGrid({ onPick }: { onPick: (emoji: string) => void }): React.JSX.Element {
  const emojis = useReactionEmojis()
  return (
    <div className="grid max-w-72 grid-cols-8 gap-0.5">
      {emojis.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onPick(emoji)}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-lg transition-colors hover:bg-quaternary-bg"
        >
          {emoji}
        </button>
      ))}
    </div>
  )
}

function ReactionButton({ onPick, className, iconClassName, align = 'end' }: { onPick: (emoji: string) => void; className: string; iconClassName: string; align?: 'start' | 'end' }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Add a reaction" className={className}>
              <EmojiAddIcon className={iconClassName} />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Add a reaction</TooltipContent>
      </Tooltip>
      <PopoverContent className="w-auto p-2" align={align}>
        <QuickEmojiGrid
          onPick={(emoji) => {
            onPick(emoji)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

const sortedReactions = (comment: Comment): [string, CommentUser[]][] =>
  Object.entries(comment.reactions)
    .filter(([, users]) => users.length > 0)
    .sort((a, b) => b[1].length - a[1].length)

function Reactions({ comment, onReact, onView, compact }: { comment: Comment; onReact: (emoji: string) => void; onView: (emoji?: string) => void; compact?: boolean }): React.JSX.Element | null {
  const { token } = useAuth()
  const { user } = useCurrentUser()
  const { name } = useCommentIdentity()
  const sorted = sortedReactions(comment)
  if (!sorted.length) return null
  const shown = sorted.slice(0, 5)
  const overflow = sorted.length - shown.length
  const pad = compact ? 'px-2 py-0.5' : 'px-2 py-1'
  return (
    <div className="mt-1.5 flex flex-wrap items-stretch gap-1.5">
      {shown.map(([emoji, users]) => {
        const mine = !!user && users.some((u) => u.id === user.id)
        const names = users.slice(0, 3).map(name)
        const remaining = users.length - names.length
        const list = names.length === 1 ? names[0] : remaining > 0 ? names.join(', ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
        return (
          <Tooltip key={emoji} delayDuration={500}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onReact(emoji)}
                className={cn(
                  'flex cursor-pointer items-center gap-1 rounded-lg border text-sm transition-colors',
                  pad,
                  mine ? 'border-link/30 bg-link/10 text-link' : 'border-border-card bg-quaternary-bg text-primary-text hover:border-link/30'
                )}
              >
                <span>{emoji}</span>
                <span className="text-xs font-medium tabular-nums">{users.length}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>
              {emoji} reacted by {list}
              {remaining > 0 && (
                <>
                  {' and '}
                  <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onView(emoji)}>
                    {remaining} {remaining === 1 ? 'other' : 'others'}
                  </button>
                </>
              )}
            </TooltipContent>
          </Tooltip>
        )
      })}
      {overflow > 0 && (
        <button
          type="button"
          onClick={() => onView()}
          className={cn('flex cursor-pointer items-center gap-1 rounded-lg border border-border-card bg-quaternary-bg text-sm font-medium text-secondary-text hover:border-link/30 hover:text-primary-text', pad)}
        >
          +{overflow} more
        </button>
      )}
      {token && (
        <ReactionButton
          onPick={onReact}
          align="start"
          className={cn('flex cursor-pointer items-center justify-center rounded-lg border border-border-card bg-quaternary-bg text-primary-text hover:border-link/30 hover:brightness-110', pad)}
          iconClassName="h-[1.1em] w-[1.1em]"
        />
      )}
    </div>
  )
}

export function KeyHints({ busy, busyLabel, action, disabled, onCancel, onSubmit }: { busy: boolean; busyLabel: string; action: string; disabled: boolean; onCancel: () => void; onSubmit: () => void }): React.JSX.Element {
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-secondary-text">
      {busy ? (
        <span>{busyLabel}</span>
      ) : (
        <>
          <span>Esc to </span>
          <button type="button" className="cursor-pointer text-link hover:underline" onClick={onCancel}>
            cancel
          </button>
          <span> • Enter to </span>
          <button type="button" className="cursor-pointer text-link hover:underline disabled:cursor-not-allowed disabled:opacity-60" disabled={disabled} onClick={onSubmit}>
            {action}
          </button>
        </>
      )}
    </div>
  )
}

export function Composer({
  value,
  onChange,
  onSubmit,
  onCancel,
  busy,
  rows,
  placeholder,
  action,
  busyLabel,
  label,
  emoji = true,
  images,
  className = 'bg-tertiary-bg'
}: {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onCancel: () => void
  busy: boolean
  rows: number
  placeholder: string
  action: string
  busyLabel: string
  label?: React.ReactNode
  emoji?: boolean
  images?: CommentImages
  className?: string
}): React.JSX.Element {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const cursorRef = useRef<number | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  const canSubmit = (!!value.trim() || !!images?.urls.length) && !busy && !images?.uploading
  const roomFor = (count: number): boolean => {
    if (!images) return false
    if (!images.limit) {
      showToast('Only supporters can attach images to comments')
      return false
    }
    if (images.attachments.length + count > images.limit) {
      showToast(`You can attach up to ${images.limit} ${images.limit === 1 ? 'image' : 'images'} per comment`)
      return false
    }
    return true
  }
  const attach = (files: File[]): void => {
    const picked = files.filter((file) => file.type.startsWith('image/'))
    if (picked.length && roomFor(picked.length)) images?.add(picked)
  }
  const insert = (emojiText: string): void => {
    const at = cursorRef.current ?? value.length
    const next = value.slice(0, at) + emojiText + value.slice(at)
    onChange(next)
    setEmojiOpen(false)
    requestAnimationFrame(() => {
      const el = ref.current
      if (!el) return
      el.focus()
      el.setSelectionRange(at + emojiText.length, at + emojiText.length)
    })
  }
  return (
    <div
      className={cn('rounded-lg border transition-colors focus-within:border-button-info', dragging ? 'border-dashed border-button-info' : 'border-border-card', className)}
      onDragOver={(event) => {
        if (!images || !event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        if (!images) return
        event.preventDefault()
        setDragging(false)
        attach([...event.dataTransfer.files])
      }}
    >
      {label && <div className="flex items-center gap-1 px-3 pt-2.5 text-xs text-secondary-text">{label}</div>}
      <textarea
        ref={ref}
        value={value}
        rows={rows}
        maxLength={2000}
        disabled={busy}
        placeholder={placeholder}
        spellCheck={false}
        autoCorrect="off"
        autoComplete="off"
        autoCapitalize="off"
        onChange={(event) => onChange(event.target.value)}
        onPaste={(event) => {
          const files = [...event.clipboardData.files]
          if (!images || !files.some((file) => file.type.startsWith('image/'))) return
          event.preventDefault()
          attach(files)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel()
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            if (canSubmit) onSubmit()
          }
        }}
        className="w-full resize-none bg-transparent p-3 text-sm text-primary-text placeholder-secondary-text focus:outline-none disabled:opacity-60"
      />
      {images && <AttachmentTray attachments={images.attachments} onRemove={images.remove} />}
      <div className={cn('flex items-center gap-2 border-t border-border-card px-3 py-2', emoji || images ? 'justify-between' : 'justify-end')}>
        <div className="flex items-center gap-0.5">
        {emoji && (
          <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
            <Tooltip delayDuration={500}>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-secondary-text hover:text-primary-text"
                    onPointerDown={() => {
                      cursorRef.current = ref.current?.selectionStart ?? null
                    }}
                  >
                    <FaceSmileIcon className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>Add an emoji</TooltipContent>
            </Tooltip>
            <PopoverContent align="start" side="bottom" sideOffset={8} className="w-auto overflow-hidden p-0" onOpenAutoFocus={(event) => event.preventDefault()}>
              <EmojiPanel onSelect={insert} />
            </PopoverContent>
          </Popover>
        )}
        {images && (
          <>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={IMAGE_TYPES}
              className="hidden"
              aria-label="Choose comment images"
              onChange={(event) => {
                attach([...(event.target.files ?? [])])
                event.target.value = ''
                ref.current?.focus()
              }}
            />
            <Tooltip delayDuration={500}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Attach images"
                  disabled={busy}
                  className="h-7 w-7 p-0 text-secondary-text hover:text-primary-text"
                  onClick={() => roomFor(1) && fileRef.current?.click()}
                >
                  <ImageIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Attach images</TooltipContent>
            </Tooltip>
          </>
        )}
        </div>
        <KeyHints busy={busy} busyLabel={busyLabel} action={action} disabled={!canSubmit} onCancel={onCancel} onSubmit={onSubmit} />
      </div>
    </div>
  )
}

function ReactionsDialog({ comment, emoji, onEmoji, onClose, onUnreact }: { comment: Comment; emoji: string | null; onEmoji: (emoji: string) => void; onClose: () => void; onUnreact: (emoji: string) => void }): React.JSX.Element {
  const { token } = useAuth()
  const { user } = useCurrentUser()
  const sorted = sortedReactions(comment)
  const active = sorted.find(([e]) => e === emoji)?.[0] ?? sorted[0]?.[0]
  return (
    <Dialog open={emoji !== null && sorted.length > 0} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md gap-0 rounded-lg bg-secondary-bg p-0" aria-describedby={undefined}>
        <div className="flex items-center justify-between border-b border-border-card px-4 py-3">
          <DialogTitle className="text-base font-semibold">Reactions</DialogTitle>
        </div>
        <div className="flex h-[22rem]">
          <div className="w-24 shrink-0 space-y-0.5 overflow-y-auto border-r border-border-card p-1.5">
            {sorted.map(([e, users]) => (
              <button
                key={e}
                type="button"
                onClick={() => onEmoji(e)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-2 transition-colors',
                  active === e ? 'bg-link/15 text-link' : 'text-primary-text hover:bg-quaternary-bg'
                )}
              >
                <span>{e}</span>
                <span className="text-sm font-medium">{users.length}</span>
              </button>
            ))}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5 overflow-y-auto p-2">
            {(sorted.find(([e]) => e === active)?.[1] ?? []).map((reactor) => (
              <div key={reactor.id} className="group flex items-center gap-3 rounded-md px-2 py-2">
                <CommentAvatar user={reactor} size={9} />
                <div className="min-w-0 flex-1 truncate">
                  <AuthorName user={reactor} className="text-sm font-medium text-primary-text transition-colors hover:text-link" />
                </div>
                {token && user?.id === reactor.id && active && (
                  <Tooltip delayDuration={500}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="Remove reaction"
                        onClick={() => onUnreact(active)}
                        className="shrink-0 cursor-pointer rounded p-0.5 text-secondary-text opacity-0 transition-colors group-hover:opacity-100 hover:bg-button-danger/10 hover:text-button-danger focus-visible:opacity-100"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                          <path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>Remove reaction</TooltipContent>
                  </Tooltip>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-end px-4 py-3">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ReportDialog({ comment, onClose }: { comment: Comment | null; onClose: () => void }): React.JSX.Element {
  const { token } = useAuth()
  const { name } = useCommentIdentity()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (): Promise<void> => {
    if (!comment || !token || !reason.trim()) return
    setBusy(true)
    try {
      await commentsApi.report(token, comment.id, reason.trim())
      showToast('Comment reported', { description: 'Thanks, a moderator will take a look.' })
      setReason('')
      onClose()
    } catch {
      showToast("Couldn't report this comment")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={!!comment} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Report Comment</DialogTitle>
        </DialogHeader>
        {comment && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border-card bg-tertiary-bg/50 p-3">
              <div className="flex gap-3">
                <div className="flex shrink-0 items-start pt-1.5">
                  <CommentAvatar user={comment.user} size={7} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-col pt-1.5 pb-1.5">
                    <span className="text-sm font-semibold text-primary-text">{name(comment.user)}</span>
                    <CommentTimestamp date={comment.date} editedAt={null} />
                  </div>
                  <p className="line-clamp-4 pb-1 text-sm break-words text-primary-text/80">{comment.content}</p>
                </div>
              </div>
            </div>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={4}
              maxLength={500}
              placeholder="Please provide a reason for reporting this comment..."
              className="w-full resize-none rounded-lg border border-border-card bg-tertiary-bg p-3 text-sm text-primary-text placeholder-secondary-text focus:border-button-info focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="destructive" disabled={busy || !reason.trim()} onClick={() => void submit()}>
                {busy ? 'Submitting...' : 'Submit Report'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

interface Actions {
  reply?: () => void
  viewReactions?: () => void
  react: (emoji: string) => void
  copyLink: () => void
  edit?: () => void
  remove?: () => void
  report?: () => void
}

function MenuItems({ actions, Item, separator }: { actions: Actions; Item: typeof DropdownMenuItem | typeof ContextMenuItem; separator?: React.ReactNode }): React.JSX.Element {
  const iconClass = 'mr-2 h-4 w-4'
  return (
    <>
      {separator && actions.reply && (
        <Item onClick={actions.reply}>
          <ReplyIcon className={iconClass} />
          Reply
        </Item>
      )}
      {actions.viewReactions && (
        <Item onClick={actions.viewReactions}>
          <FaceSmileIcon className={iconClass} />
          View Reactions
        </Item>
      )}
      <Item onClick={actions.copyLink}>
        <ClipboardIcon className={iconClass} />
        Copy comment link
      </Item>
      {separator && (actions.edit || actions.remove || actions.report) && separator}
      {actions.edit && (
        <Item onClick={actions.edit}>
          <PencilIcon className={iconClass} />
          Edit Comment
        </Item>
      )}
      {actions.remove && (
        <Item onClick={actions.remove} className={DANGER}>
          <TrashIcon className={iconClass} />
          Delete Comment
        </Item>
      )}
      {actions.report && (
        <Item onClick={actions.report} className={DANGER}>
          <FlagIcon className={iconClass} />
          Report Comment
        </Item>
      )}
    </>
  )
}

function RowButtons({ actions, small }: { actions: Actions; small?: boolean }): React.JSX.Element | null {
  const { token } = useAuth()
  if (!token) return null
  const button = cn(
    'p-0 text-secondary-text opacity-100 transition-all duration-200 hover:bg-quaternary-bg hover:text-primary-text',
    small ? 'h-7 w-7 rounded-md' : 'h-8 w-8 rounded-lg'
  )
  const icon = small ? 'h-3.5 w-3.5' : 'h-4 w-4'
  return (
    <div className="flex items-center gap-1">
      {actions.reply && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="sm" className={button} onClick={actions.reply} aria-label="Reply">
              <ReplyIcon className={icon} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Reply</TooltipContent>
        </Tooltip>
      )}
      <ReactionButton onPick={actions.react} className={cn('inline-flex cursor-pointer items-center justify-center', button)} iconClassName={icon} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className={cn(button, 'text-primary-text')} aria-label="More actions">
            <EllipsisIcon className={icon} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <MenuItems actions={actions} Item={DropdownMenuItem} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function RowMenu({ actions, children }: { actions: Actions; children: React.ReactNode }): React.JSX.Element {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <MenuItems actions={actions} Item={ContextMenuItem} separator={<ContextMenuSeparator />} />
      </ContextMenuContent>
    </ContextMenu>
  )
}

function useActions(
  comment: Comment,
  onChanged: (updated: Comment | null) => void,
  setReporting: (comment: Comment) => void
): { actions: Omit<Actions, 'reply'>; editing: boolean; editor: React.ReactNode; viewReactions: (emoji?: string) => void; reactionsDialog: React.ReactNode } {
  const { token } = useAuth()
  const { user } = useCurrentUser()
  const { link } = useContext(CommentsContext)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<string | null>(null)
  const isOwn = !!user && user.id === comment.user.id

  const react = async (emoji: string): Promise<void> => {
    if (!token || !user) return
    const existing = comment.reactions[emoji] ?? []
    const next = { ...comment.reactions }
    if (existing.some((u) => u.id === user.id)) {
      next[emoji] = existing.filter((u) => u.id !== user.id)
      if (!next[emoji].length) delete next[emoji]
    } else {
      next[emoji] = [...existing, commentUserFrom(user)]
    }
    onChanged({ ...comment, reactions: next })
    try {
      await commentsApi.react(token, comment.id, emoji)
    } catch {
      onChanged(comment)
    }
  }

  const save = async (): Promise<void> => {
    const content = draft.trim()
    if (!content || !token) return
    setBusy(true)
    try {
      await commentsApi.edit(token, comment.id, content)
      onChanged({ ...comment, content, edited_at: Math.floor(Date.now() / 1000) })
      setEditing(false)
    } catch {
      showToast('Failed to update comment')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (): Promise<void> => {
    if (!token || !window.confirm('Delete this comment? This cannot be undone.')) return
    try {
      await commentsApi.remove(token, comment.id)
      onChanged(null)
      showToast('Comment deleted')
    } catch {
      showToast('Failed to delete comment')
    }
  }

  const posted = seconds(comment.date) ?? 0
  const viewReactions = (emoji?: string): void => setViewing(emoji ?? sortedReactions(comment)[0]?.[0] ?? '')
  const actions: Omit<Actions, 'reply'> = {
    react: (emoji) => void react(emoji),
    viewReactions: sortedReactions(comment).length ? () => viewReactions() : undefined,
    copyLink: () =>
      void navigator.clipboard.writeText(`${link ?? 'https://jailbreakchangelogs.com'}#comment-${comment.id}`).then(
        () => showToast('Comment link copied'),
        () => showToast('Failed to copy comment link')
      ),
    edit:
      token && isOwn && Date.now() / 1000 - posted < EDIT_WINDOW_S
        ? () => {
            setDraft(comment.content)
            setEditing(true)
          }
        : undefined,
    remove: token && isOwn ? () => void remove() : undefined,
    report: token && !isOwn ? () => setReporting(comment) : undefined
  }

  const editor = editing ? (
    <Composer
      value={draft}
      onChange={setDraft}
      onSubmit={() => void save()}
      onCancel={() => setEditing(false)}
      busy={busy}
      rows={3}
      placeholder=""
      action="save"
      busyLabel="Updating..."
      emoji={false}
    />
  ) : null

  const reactionsDialog = <ReactionsDialog comment={comment} emoji={viewing} onEmoji={setViewing} onClose={() => setViewing(null)} onUnreact={(emoji) => void react(emoji)} />

  return { actions, editing, editor, viewReactions, reactionsDialog }
}

function Body({ content }: { content: string }): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const lines = content.split(/\r?\n/)
  const truncate = lines.length > MAX_VISIBLE_LINES || content.length > MAX_VISIBLE_CHARS
  const visible =
    truncate && !expanded
      ? lines.length > MAX_VISIBLE_LINES
        ? lines.slice(0, MAX_VISIBLE_LINES).join('\n')
        : `${content.slice(0, MAX_VISIBLE_CHARS)}...`
      : content
  return (
    <div className="max-w-none">
      <p className="text-sm leading-relaxed wrap-break-word whitespace-pre-wrap text-primary-text">
        <LinkifiedText text={visible} />
      </p>
      {truncate && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-2 inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-link hover:underline">
          {expanded ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  )
}

function Badges({ user }: { user: CommentUser }): React.JSX.Element {
  return <UserBadges usernumber={user.usernumber} premiumType={user.premiumtype} flags={user.flags} size="sm" bare limit={1} />
}

function ReplyRow({
  reply,
  target,
  rail,
  onChanged,
  onReply,
  setReporting,
  form
}: {
  reply: Comment
  target: Comment | null
  rail: boolean
  onChanged: (updated: Comment | null) => void
  onReply?: () => void
  setReporting: (comment: Comment) => void
  form: React.ReactNode
}): React.JSX.Element {
  const { name } = useCommentIdentity()
  const { actions, editing, editor, viewReactions, reactionsDialog } = useActions(reply, onChanged, setReporting)
  const all: Actions = { ...actions, reply: onReply }
  return (
    <div className="relative pt-3 pl-6">
      {rail && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-border-card" />}
      <span aria-hidden="true" className={cn('absolute top-0 left-0 w-8 rounded-bl-lg border-b-2 border-l-2 border-border-card', target ? 'h-15' : 'h-10')} />
      <RowMenu actions={all}>
        <div id={`comment-${reply.id}`} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg px-2 py-2">
          {target && (
            <div className="col-span-2 min-w-0 pl-11">
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-secondary-text">
                <TurnDownRightIcon className="h-3.5 w-3.5 shrink-0" />
                <CommentAvatar user={target.user} size={4} />
                <span className="max-w-40 shrink-0 truncate font-medium text-primary-text">{name(target.user)}</span>
                <span className="min-w-0 truncate">{target.content}</span>
              </span>
            </div>
          )}
          <div className="flex w-8 shrink-0 items-start pt-1">
            <UserProfilePopover userId={reply.user.id}>
              <button type="button" className="block cursor-pointer" aria-label={`View ${name(reply.user)}'s profile card`}>
                <CommentAvatar user={reply.user} size={8} />
              </button>
            </UserProfilePopover>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2 pb-1">
              <div className="flex min-w-0 flex-col">
                <div className="flex flex-wrap items-center gap-1">
                  <AuthorName user={reply.user} className="max-w-50 truncate text-sm font-semibold text-primary-text transition-colors hover:text-link" />
                  <Badges user={reply.user} />
                </div>
                <CommentTimestamp date={reply.date} editedAt={reply.edited_at} />
              </div>
              <RowButtons actions={all} small />
            </div>
            {editing ? editor : <Body content={reply.content} />}
            <CommentImageGrid images={reply.images} />
            <Reactions comment={reply} onReact={actions.react} onView={viewReactions} compact />
            {reactionsDialog}
          </div>
        </div>
      </RowMenu>
      {form && <div className="mt-2 pl-11">{form}</div>}
    </div>
  )
}

export function CommentItem({
  comment,
  onChanged,
  onReplyChanged,
  onReplyPosted
}: {
  comment: Comment
  onChanged: (updated: Comment | null) => void
  onReplyChanged: (replyId: number, updated: Comment | null) => void
  onReplyPosted: (reply: Comment) => void
}): React.JSX.Element {
  const { token } = useAuth()
  const { user } = useCurrentUser()
  const { name } = useCommentIdentity()
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const [replyDraft, setReplyDraft] = useState('')
  const [posting, setPosting] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [reporting, setReporting] = useState<Comment | null>(null)
  const { actions, editing, editor, viewReactions, reactionsDialog } = useActions(comment, onChanged, setReporting)
  const replyImages = useCommentImages()

  const replies = useMemo(() => [...(comment.replies ?? [])].sort((a, b) => (seconds(a.date) ?? 0) - (seconds(b.date) ?? 0)), [comment.replies])
  const shown = expanded ? replies : replies.slice(-PREVIEW_REPLIES)
  const hidden = replies.length - shown.length

  const startReply = (target: Comment): void => {
    setReplyDraft('')
    replyImages.clear()
    setReplyTo((current) => (current?.id === target.id ? null : target))
  }

  const submitReply = async (): Promise<void> => {
    const content = replyDraft.trim()
    const images = replyImages.urls
    if ((!content && !images.length) || replyImages.uploading || !token || !user || !replyTo) return
    setPosting(true)
    try {
      const result = await commentsApi.post(token, Number(comment.item_id), comment.item_type, content, comment.id, images)
      onReplyPosted({
        id: result.id,
        content,
        date: Math.floor(Date.now() / 1000),
        item_id: comment.item_id,
        item_type: comment.item_type,
        edited_at: null,
        parent_id: comment.id,
        reply_to_id: replyTo.id,
        user: commentUserFrom(user),
        reactions: {},
        images
      })
      replyImages.clear()
      setReplyDraft('')
      setReplyTo(null)
      setExpanded(true)
    } catch {
      showToast('Failed to post reply')
    } finally {
      setPosting(false)
    }
  }

  const replyForm = (target: Comment): React.ReactNode =>
    token && replyTo?.id === target.id ? (
      <Composer
        key={target.id}
        value={replyDraft}
        onChange={setReplyDraft}
        onSubmit={() => void submitReply()}
        onCancel={() => setReplyTo(null)}
        busy={posting}
        rows={2}
        placeholder="Write a reply..."
        action="post"
        busyLabel="Posting..."
        images={replyImages}
        label={
          target.id !== comment.id && (
            <>
              <span>Replying to</span>
              <span className="font-medium text-primary-text">{name(target.user)}</span>
            </>
          )
        }
      />
    ) : null

  const all: Actions = { ...actions, reply: token ? () => startReply(comment) : undefined }

  return (
    <div id={`comment-${comment.id}`} className="relative transition-all duration-200">
      <RowMenu actions={all}>
        <div className="flex gap-3 rounded-lg px-2 py-1">
          <div className="flex w-10 shrink-0 flex-col items-center pt-1.5">
            <UserProfilePopover userId={comment.user.id}>
              <button type="button" className="block cursor-pointer" aria-label={`View ${name(comment.user)}'s profile card`}>
                <CommentAvatar user={comment.user} size={10} />
              </button>
            </UserProfilePopover>
            {replies.length > 0 && <span aria-hidden="true" className="mt-1 -mb-1 w-0.5 flex-1 bg-border-card" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2 pt-1.5 pb-1.5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex min-w-0 flex-col">
                  <div className="flex flex-wrap items-center gap-2">
                    <AuthorName user={comment.user} className="block max-w-50 truncate text-base font-semibold text-primary-text transition-colors duration-200 hover:text-link" />
                    <Badges user={comment.user} />
                  </div>
                  <CommentTimestamp date={comment.date} editedAt={comment.edited_at} />
                </div>
              </div>
              <RowButtons actions={all} />
            </div>
            <div>{editing ? editor : <Body content={comment.content} />}</div>
            <CommentImageGrid images={comment.images} />
            <Reactions comment={comment} onReact={actions.react} onView={viewReactions} />
            {reactionsDialog}
          </div>
        </div>
      </RowMenu>
      <div className="ml-13">
        {replies.length > 0 && (
          <div className="-ml-[calc(1.5rem+1px)]">
            {replies.length > PREVIEW_REPLIES && (
              <div className="relative pt-3 pb-1 pl-8">
                <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-border-card" />
                <button
                  type="button"
                  className="flex cursor-pointer items-center gap-1 text-xs font-medium text-link transition-colors hover:text-link-hover"
                  onClick={() => setExpanded((v) => !v)}
                >
                  {expanded ? <ChevronDownIcon className="h-3.5 w-3.5" /> : <ChevronUpIcon className="h-3.5 w-3.5" />}
                  {expanded ? 'Hide earlier replies' : `View ${hidden} earlier ${hidden === 1 ? 'reply' : 'replies'}`}
                </button>
              </div>
            )}
            {shown.map((reply, index) => (
              <ReplyRow
                key={reply.id}
                reply={reply}
                target={reply.reply_to_id && reply.reply_to_id !== comment.id ? (replies.find((r) => r.id === reply.reply_to_id) ?? null) : null}
                rail={index < shown.length - 1}
                onChanged={(updated) => onReplyChanged(reply.id, updated)}
                onReply={token ? () => startReply(reply) : undefined}
                setReporting={setReporting}
                form={replyForm(reply)}
              />
            ))}
          </div>
        )}
        {replyTo?.id === comment.id && <div className="mt-3">{replyForm(comment)}</div>}
      </div>
      <ReportDialog comment={reporting} onClose={() => setReporting(null)} />
    </div>
  )
}
