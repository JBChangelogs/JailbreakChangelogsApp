import { useEffect, useMemo, useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { CategoryIconBadge } from '@renderer/lib/categoryIcons'
import {
  formatFullValue,
  getDemandColor,
  getItemImagePath,
  getTrendColor,
  handleImageError,
  parseCashValue
} from '@renderer/lib/itemValueUtils'
import {
  addRowToSide,
  removeAmountFromSide,
  sideValue,
  totalCount,
  type TradeItemDraft,
  type TradeItemDraftKey
} from '@renderer/lib/tradeItemDraft'
import { useCalculator } from '@renderer/contexts/CalculatorContext'
import { useItems } from '@renderer/hooks/useItems'
import { getCustomTradeTypeIconUrl, isCustomTradeItemId } from '@shared/trading'
import type { Item } from '@shared/item'
import type { TradeSide } from '@renderer/hooks/useTradeComposer'
import { ItemPicker } from './ItemPicker'

export type Condition = 'clean' | 'duped' | 'og'
export type DragState = { side: TradeSide; draft: TradeItemDraft; count: number; x: number; y: number; over: TradeSide | null } | null

const sideAt = (x: number, y: number): TradeSide | null =>
  (document.elementFromPoint(x, y)?.closest('[data-side]')?.getAttribute('data-side') as TradeSide | null | undefined) ?? null

const conditionOf = (d: { duped: boolean; og: boolean }): Condition => (d.duped ? 'duped' : d.og ? 'og' : 'clean')
export const keyOf = (draft: TradeItemDraft): TradeItemDraftKey => ({ id: draft.id, duped: draft.duped, og: draft.og })

const CONDITION_STYLES: Record<Condition, string> = {
  clean: 'bg-status-success text-form-button-text',
  duped: 'bg-status-error text-form-button-text',
  og: 'border border-[#FFD700]/50 bg-[#FFD700]/10 text-primary-text'
}
const CONDITION_LABELS: Record<Condition, string> = { clean: 'Clean', duped: 'Duped', og: 'OG' }

function Icon({ d, className }: { d: string; className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  )
}

const PLUS = 'M12 4.5v15m7.5-7.5h-15'
const MINUS = 'M5 12h14'
const X = 'M6 18 18 6M6 6l12 12'
const SWAP = 'M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5'
const CHEVRON = 'm6 9 6 6 6-6'

const known = (value: string | null | undefined): value is string => !!value && value !== 'N/A'

const CARD_SIZE = 'h-48 w-40'

function MarketRow({ label, value, color }: { label: string; value: string | null | undefined; color: (v: string) => string }): React.JSX.Element {
  const shown = known(value) ? value : 'Unknown'
  return (
    <div className="flex min-w-0 items-center justify-between gap-1.5 text-[10px]">
      <span className="shrink-0 text-secondary-text">{label}</span>
      <span className={`min-w-0 truncate rounded px-1.5 py-px leading-tight font-semibold ${color(shown)}`}>{shown}</span>
    </div>
  )
}

const stepButton =
  'flex h-6 w-6 items-center justify-center rounded-full text-white transition-colors hover:bg-white/20 disabled:opacity-40'

const SHOW_ON_HOVER = 'opacity-0 transition-opacity group-hover:opacity-100 group-has-[[data-state=open]]:opacity-100'
const HIDE_ON_HOVER = 'transition-opacity group-hover:opacity-0 group-has-[[data-state=open]]:opacity-0'

/** What a card shows: image with badges, name, value, demand and trend. Shared by the card and its drag ghost. */
export function CardFace({
  draft,
  item,
  interactive = false,
  children
}: {
  draft: TradeItemDraft
  item: Item | undefined
  interactive?: boolean
  children?: React.ReactNode
}): React.JSX.Element {
  const isCustom = isCustomTradeItemId(draft.id)
  const condition = conditionOf(draft)
  const unit = draft.duped ? draft.dupedValue : draft.cashValue
  const showOnHover = interactive ? SHOW_ON_HOVER : 'opacity-0'
  const hideOnHover = interactive ? HIDE_ON_HOVER : ''

  return (
    <>
      <div className="relative h-24 shrink-0 bg-tertiary-bg">
        <img
          src={isCustom ? getCustomTradeTypeIconUrl(draft.id.replace(' ', '_')) : getItemImagePath(draft.type, draft.name)}
          alt=""
          onError={handleImageError}
          draggable={false}
          className={`h-full w-full ${isCustom ? 'object-contain p-4' : 'object-cover'}`}
        />
        <div className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent ${showOnHover}`} />

        {condition !== 'clean' && (
          <span
            className={`absolute top-1.5 left-1.5 inline-flex h-5 items-center rounded-md px-1.5 text-[10px] leading-none font-semibold ${CONDITION_STYLES[condition]} ${hideOnHover}`}
          >
            {CONDITION_LABELS[condition]}
          </span>
        )}
        {!isCustom && (
          <div className={`pointer-events-none absolute top-1.5 right-1.5 ${hideOnHover}`}>
            <CategoryIconBadge type={draft.type} isLimited={item?.is_limited === 1} isSeasonal={item?.is_seasonal === 1} className="h-4 w-4" />
          </div>
        )}
        {draft.amount > 1 && (
          <span
            className={`absolute right-1.5 bottom-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums ${hideOnHover}`}
          >
            ×{draft.amount}
          </span>
        )}

        {children}
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-2.5 py-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <p className="truncate text-xs font-medium text-primary-text">{draft.name}</p>
          </TooltipTrigger>
          <TooltipContent className="max-h-64 max-w-72 overflow-y-auto whitespace-pre-wrap">
            {known(item?.notes) ? `${draft.name}\n\n${item.notes}` : draft.name}
          </TooltipContent>
        </Tooltip>
        {!isCustom && (
          <>
            <p className="truncate text-sm font-bold text-primary-text tabular-nums">
              {parseCashValue(unit ?? null) > 0 ? formatFullValue(unit ?? null) : 'N/A'}
            </p>
            <div className="mt-auto space-y-0.5">
              <MarketRow label={draft.duped ? 'Duped demand' : 'Demand'} value={draft.duped ? item?.duped_demand : item?.demand} color={getDemandColor} />
              <MarketRow label="Trend" value={item?.trend} color={getTrendColor} />
            </div>
          </>
        )}
      </div>
    </>
  )
}

function TradeItemCard({
  draft,
  item,
  side,
  dragging,
  onGrab
}: {
  draft: TradeItemDraft
  item: Item | undefined
  side: TradeSide
  dragging: boolean
  onGrab: (e: React.PointerEvent<HTMLDivElement>) => void
}): React.JSX.Element {
  const { composer } = useCalculator()
  const isCustom = isCustomTradeItemId(draft.id)
  const condition = conditionOf(draft)
  const key = keyOf(draft)
  const showOnHover = SHOW_ON_HOVER

  return (
    <div
      data-card
      onPointerDown={onGrab}
      className={`group relative flex ${CARD_SIZE} shrink-0 cursor-grab touch-none select-none flex-col overflow-hidden rounded-xl border border-border-card bg-tertiary-bg/40 transition-[border-color,opacity] hover:border-border-focus active:cursor-grabbing ${dragging ? 'opacity-40' : ''}`}
    >
      <CardFace draft={draft} item={item} interactive>
        {!isCustom && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Condition: ${CONDITION_LABELS[condition]}`}
                className={`absolute top-1.5 left-1.5 inline-flex h-5 items-center gap-0.5 rounded-md px-1.5 text-[10px] leading-none font-semibold ${CONDITION_STYLES[condition]} ${showOnHover}`}
              >
                {CONDITION_LABELS[condition]}
                <Icon d={CHEVRON} className="h-2.5 w-2.5 opacity-80" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={condition}
                onValueChange={(next) => composer.setCondition(side, key, { duped: next === 'duped', og: next === 'og' })}
              >
                <DropdownMenuRadioItem value="clean">Clean</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="duped">Duped</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="og">OG</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <button
          type="button"
          onClick={() => composer.removeAmount(side, key, draft.amount)}
          aria-label={`Remove ${draft.name}`}
          className={`absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-status-error ${showOnHover}`}
        >
          <Icon d={X} className="h-3.5 w-3.5" />
        </button>
        <div
          className={`absolute bottom-1.5 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-black/60 px-0.5 backdrop-blur-sm ${showOnHover}`}
        >
          <button type="button" onClick={() => composer.removeAmount(side, key, 1)} className={stepButton} aria-label={`Remove one ${draft.name}`}>
            <Icon d={MINUS} className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-4 text-center text-xs font-bold text-white tabular-nums">{draft.amount}</span>
          <button
            type="button"
            onClick={() => item && composer.addItem(side, item, draft.duped, draft.og)}
            disabled={!item}
            className={stepButton}
            aria-label={`Add another ${draft.name}`}
          >
            <Icon d={PLUS} className="h-3.5 w-3.5" />
          </button>
        </div>
      </CardFace>
    </div>
  )
}

/** The card that follows the cursor while dragging. Red with "Remove" when dropping would remove it. */
export function CardGhost({
  draft,
  item,
  removing,
  x,
  y
}: {
  draft: TradeItemDraft
  item: Item | undefined
  removing: boolean
  x: number
  y: number
}): React.JSX.Element {
  const [lifted, setLifted] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLifted(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <div
      className={`pointer-events-none fixed z-[2000] flex ${CARD_SIZE} -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border bg-secondary-bg shadow-2xl transition-[rotate,scale,border-color] duration-200 ease-out ${lifted ? 'scale-105 rotate-3' : ''} ${removing ? 'border-status-error' : 'border-border-focus'}`}
      style={{ left: x, top: y }}
    >
      <CardFace draft={draft} item={item} />
      {removing && (
        <div className="absolute inset-0 flex items-center justify-center bg-status-error/25">
          <span className="rounded-md bg-status-error px-2 py-1 text-xs font-semibold text-form-button-text">Remove</span>
        </div>
      )}
    </div>
  )
}

export function TradeSidePanel({
  side,
  drag,
  setDrag
}: {
  side: TradeSide
  drag: DragState
  setDrag: (drag: DragState) => void
}): React.JSX.Element {
  const { composer } = useCalculator()
  const { items } = useItems()
  const byId = useMemo(() => new Map(items.map((item) => [String(item.id), item])), [items])
  const [pickerAt, setPickerAt] = useState<{ x: number; y: number } | null>(null)
  const giving = side === 'offering'
  const drafts = giving ? composer.offering : composer.requesting
  const count = totalCount(drafts)
  const total = sideValue(drafts)
  const dropTarget = !!drag && drag.side !== side && drag.over === side

  const grab = (e: React.PointerEvent<HTMLDivElement>, draft: TradeItemDraft): void => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX
    const y0 = e.clientY
    let x = x0
    let y = y0
    let started = false
    let over: TradeSide | null = side
    let count = 1
    const show = (): void => setDrag({ side, draft, count, x, y, over })
    const move = (ev: PointerEvent): void => {
      if (!started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return
      started = true
      x = ev.clientX
      y = ev.clientY
      over = sideAt(x, y)
      show()
    }
    const scroll = (deltaY: number): void => {
      const next = Math.min(draft.amount, Math.max(1, count + (deltaY < 0 ? 1 : -1)))
      if (!started || deltaY === 0 || next === count) return
      count = next
      show()
    }
    const wheel = (ev: WheelEvent): void => {
      if (!started) return
      ev.preventDefault()
      scroll(ev.deltaY)
    }
    const forwarded = (ev: MessageEvent): void => {
      const data = ev.data as { kind?: string; deltaY?: number }
      if (ev.origin === location.origin && data.kind === 'overlay:drag-wheel') scroll(data.deltaY ?? 0)
    }
    const drop = (target: TradeSide | null): void => {
      const key = keyOf(draft)
      if (target === null) return composer.removeAmount(side, key, count)
      const from = removeAmountFromSide(giving ? composer.offering : composer.requesting, key, count)
      const to = addRowToSide(giving ? composer.requesting : composer.offering, { ...draft, amount: count }, Infinity)
      composer.setSides(giving ? from : to, giving ? to : from)
    }
    const stop = (end: PointerEvent | null): void => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('message', forwarded)
      if (started && end) {
        const target = sideAt(end.clientX, end.clientY)
        if (target !== side) drop(target)
      }
      setDrag(null)
    }
    const up = (ev: PointerEvent): void => stop(ev)
    const cancel = (): void => stop(null)
    const key = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape') return
      ev.preventDefault()
      ev.stopPropagation()
      stop(null)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('message', forwarded)
  }

  return (
    <>
      <section
        onClick={(e) => {
          if (!e.currentTarget.contains(e.target as Node) || (e.target as Element).closest('[data-card], button')) return
          setPickerAt({ x: e.clientX, y: e.clientY })
        }}
        data-side={side}
        className={`flex min-w-0 cursor-pointer flex-col rounded-2xl border bg-secondary-bg p-4 transition-colors hover:border-border-primary ${
          dropTarget ? 'border-button-info bg-button-info/5' : 'border-border-card'
        }`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <h3 className="text-sm font-semibold whitespace-nowrap text-primary-text">{giving ? 'You give' : 'You receive'}</h3>
            <span className="truncate text-xs whitespace-nowrap text-secondary-text tabular-nums">
              {count} {count === 1 ? 'item' : 'items'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold text-primary-text tabular-nums">{total > 0 ? total.toLocaleString() : '0'}</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => composer.setSides(drafts, drafts)}
                  disabled={drafts.length === 0}
                >
                  <Icon d={SWAP} className="h-3.5 w-3.5" />
                  Mirror
                </Button>
              </TooltipTrigger>
              <TooltipContent>Copy to {giving ? 'You receive' : 'You give'}</TooltipContent>
            </Tooltip>
          </div>
        </div>
        {drafts.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-border-card text-center">
            <Icon d={PLUS} className="h-6 w-6 text-secondary-text" />
            <span className="text-xs font-medium text-primary-text">Click to add items</span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {drafts.map((draft) => (
              <TradeItemCard
                key={`${draft.id}:${draft.duped}:${draft.og}`}
                draft={draft}
                item={byId.get(draft.id)}
                side={side}
                dragging={drag?.draft === draft && drag.count === draft.amount}
                onGrab={(e) => grab(e, draft)}
              />
            ))}
          </div>
        )}
      </section>
      <ItemPicker
        at={pickerAt}
        onClose={() => setPickerAt(null)}
        onPick={(item, condition) => composer.addItem(side, item, condition === 'duped', condition === 'og')}
      />
    </>
  )
}
