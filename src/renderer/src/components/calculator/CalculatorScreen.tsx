import { useEffect, useRef, useState } from 'react'
import { useCalculator } from '@renderer/contexts/CalculatorContext'
import { useItems } from '@renderer/hooks/useItems'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Kbd } from '@renderer/components/ui/kbd'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { formatFullValue } from '@renderer/lib/itemValueUtils'
import { showToast } from '@renderer/lib/toast'
import { totalCount, type TradeItemDraft } from '@renderer/lib/tradeItemDraft'
import { CardGhost, TradeSidePanel, type DragState } from './TradeSidePanel'
import { ScanControls } from './ScanControls'
import { InventorySuggestions } from './InventorySuggestions'

function SvgIcon({ d, className }: { d: string; className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  )
}

const SWAP_PATH = 'M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4'
const TRASH_PATH = 'M4 7h16M9 7V4h6v3m-8 0 .867 12.142A2 2 0 0 0 9.862 21h4.276a2 2 0 0 0 1.995-1.858L17 7'

const format = (n: number): string => (n === 0 ? '0' : formatFullValue(String(n)))

// Animates its content's height and opacity between shown and hidden.
function Collapsible({ hidden, children }: { hidden: boolean; children: React.ReactNode }): React.JSX.Element {
  return (
    <div
      className={`grid transition-[grid-template-rows,opacity] duration-200 ${hidden ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]'}`}
    >
      <div className="overflow-hidden">{children}</div>
    </div>
  )
}

function SummaryBar(): React.JSX.Element {
  const { composer, offeringTotal, requestingTotal } = useCalculator()
  const { offering, requesting } = composer
  const stickyRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)

  // Stuck once its top reaches the top of the scroll area (its parent).
  useEffect(() => {
    const el = stickyRef.current
    if (!el?.parentElement) return undefined
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(!!entry.rootBounds && entry.boundingClientRect.top <= entry.rootBounds.top),
      { root: el.parentElement, rootMargin: '-1px 0px 0px 0px', threshold: 1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const offeringCount = totalCount(offering)
  const requestingCount = totalCount(requesting)
  const hasItems = offeringCount > 0 || requestingCount > 0
  const difference = offeringTotal - requestingTotal
  const combined = offeringTotal + requestingTotal
  const offeringShare = combined > 0 ? (offeringTotal / combined) * 100 : 50

  // From the trader's side: giving away more than you get is the bad outcome.
  const netLabel =
    difference === 0
      ? 'Even trade'
      : difference > 0
        ? `You're giving ${format(difference)} more`
        : `You're getting ${format(-difference)} more`

  return (
    // Sticks flush under the header while browsing (-top-5 cancels the scroll area's p-5), and turns compact.
    // The wrapper is page-coloured down to the bar's corner radius from the bottom, covering the gap above the
    // bar and its top corners so items don't show through there, while the bottom corners stay open. The
    // ::before strip reaches above it to hide any sub-pixel gap under the header at fractional display scaling.
    <div
      ref={stickyRef}
      className={`sticky -top-5 z-10 bg-[linear-gradient(var(--color-primary-bg)_calc(100%-0.5rem),transparent_0)] transition-[padding] duration-200 before:absolute before:inset-x-0 before:bottom-full before:h-2 before:bg-primary-bg ${stuck ? 'pt-2' : ''}`}
    >
      <div
        className={`rounded-lg border border-border-card bg-secondary-bg px-4 transition-[padding,box-shadow] duration-200 ${stuck ? 'py-2 shadow-lg' : 'pt-3 pb-2.5'}`}
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <Collapsible hidden={stuck}>
              <p className="text-[11px] font-medium text-secondary-text">
                Offering <span className="text-secondary-text">({offeringCount})</span>
              </p>
            </Collapsible>
            <p className="truncate text-base font-bold text-primary-text tabular-nums">{format(offeringTotal)}</p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center rounded-md border px-2.5 py-1 text-xs font-bold tabular-nums border-border-card bg-tertiary-bg text-primary-text`}
          >
            {netLabel}
          </span>
          <div className="min-w-0 flex-1 text-right">
            <Collapsible hidden={stuck}>
              <p className="text-[11px] font-medium text-secondary-text">
                Requesting <span className="text-secondary-text">({requestingCount})</span>
              </p>
            </Collapsible>
            <p className="truncate text-base font-bold text-primary-text tabular-nums">{format(requestingTotal)}</p>
          </div>
        </div>

        <div
          className={`flex h-1 w-full overflow-hidden rounded-full bg-tertiary-bg transition-[margin] duration-200 ${stuck ? 'mt-1.5' : 'mt-2'}`}
        >
          {hasItems && (
            <>
              <div className="h-full bg-button-info transition-all duration-300" style={{ width: `${offeringShare}%` }} />
              <div
                className="h-full bg-quaternary-bg transition-all duration-300"
                style={{ width: `${100 - offeringShare}%` }}
              />
            </>
          )}
        </div>

      </div>
    </div>
  )
}

const headerIconButton =
  'flex h-8 w-8 items-center justify-center rounded-lg border border-border-card bg-secondary-bg text-secondary-text transition-colors hover:bg-quaternary-bg hover:text-primary-text disabled:pointer-events-none disabled:opacity-40'

function TradeActions(): React.JSX.Element {
  const { composer } = useCalculator()
  const { offering, requesting, setSides } = composer
  const [clearOpen, setClearOpen] = useState(false)
  const offeringCount = totalCount(offering)
  const requestingCount = totalCount(requesting)
  const hasItems = offeringCount > 0 || requestingCount > 0
  const clear = (which: 'offering' | 'requesting' | 'both'): void => {
    setSides(
      which === 'offering' || which === 'both' ? [] : offering,
      which === 'requesting' || which === 'both' ? [] : requesting
    )
    setClearOpen(false)
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Swap sides"
            disabled={!hasItems}
            onClick={() => setSides(requesting, offering)}
            className={headerIconButton}
          >
            <SvgIcon d={SWAP_PATH} className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Swap sides</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Clear"
            disabled={!hasItems}
            onClick={(e) => (e.shiftKey ? clear('both') : e.ctrlKey ? clear('offering') : setClearOpen(true))}
            onContextMenu={(e) => {
              if (!e.ctrlKey) return
              e.preventDefault()
              // macOS turns Ctrl+left-click into a context menu, so the button decides the side.
              clear(e.button === 0 ? 'offering' : 'requesting')
            }}
            className={`${headerIconButton} hover:border-status-error/40 hover:bg-status-error/15 hover:text-status-error`}
          >
            <SvgIcon d={TRASH_PATH} className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Clear</TooltipContent>
      </Tooltip>
      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Clear calculator?</DialogTitle>
          </DialogHeader>
          <div className="px-5 py-4 text-sm text-secondary-text">
            <p>Choose which side to clear.</p>
            <p className="mt-3 text-xs text-quaternary-text">Skip this next time:</p>
            <ul className="mt-1.5 space-y-1.5 text-xs text-quaternary-text">
              <li>
                <Kbd>Shift</Kbd> + click clears both sides
              </li>
              <li>
                <Kbd>Ctrl</Kbd> + click clears Offering
              </li>
              <li>
                <Kbd>Ctrl</Kbd> + right-click clears Requesting
              </li>
            </ul>
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t border-border-primary p-5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={offeringCount === 0}
              onClick={() => clear('offering')}
            >
              Offering
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={requestingCount === 0}
              onClick={() => clear('requesting')}
            >
              Requesting
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => clear('both')}>
              Both
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

const SHARE_PATH = 'M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z'

const toShareItems = (drafts: TradeItemDraft[]): { id: string; amount: number; duped: boolean; og: boolean }[] =>
  drafts.map(({ id, amount, duped, og }) => ({ id, amount, duped, og }))

function ShareButton(): React.JSX.Element {
  const { composer } = useCalculator()
  const { offering, requesting } = composer
  const [busy, setBusy] = useState(false)

  const share = async (): Promise<void> => {
    setBusy(true)
    try {
      const res = await fetch('https://api.jailbreakchangelogs.com/v2/calculator/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offering: toShareItems(offering), requesting: toShareItems(requesting) })
      })
      const data = (await res.json().catch(() => null)) as { code?: string; message?: string } | null
      if (!res.ok || !data?.code) throw new Error(data?.message ?? 'Please try again.')
      fetch(`https://embeds.jailbreakchangelogs.com/pregenerate/og/values/calculator.png?share=${data.code}`).catch(() => {})
      await navigator.clipboard.writeText(`https://jailbreakchangelogs.com/values/calculator?share=${data.code}`)
      showToast('Share link copied', { description: 'Paste it in Discord for a trade preview. It expires in 6 hours.' })
    } catch (err) {
      showToast("Couldn't create a share link", { description: err instanceof Error ? err.message : undefined })
    } finally {
      setBusy(false)
    }
  }

  const empty = offering.length === 0 && requesting.length === 0
  const tooMany = offering.length > 40 || requesting.length > 40
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span>
          <Button type="button" size="sm" variant="secondary" disabled={busy || empty || tooMany} onClick={() => void share()} aria-label="Share">
            <SvgIcon d={SHARE_PATH} className="h-3.5 w-3.5" />
            <span className="hidden @xl:inline">Share</span>
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {tooMany ? 'Share links support up to 40 different items per side' : 'Copy a link to this trade, with a preview in Discord'}
      </TooltipContent>
    </Tooltip>
  )
}

const IN_OVERLAY = window.parent !== window && location.pathname.endsWith('overlay.html')

function DragGhost({ drag }: { drag: NonNullable<DragState> }): React.JSX.Element {
  const { items } = useItems()
  const item = items.find((i) => String(i.id) === drag.draft.id)
  const removing = drag.over === null
  const carried = { ...drag.draft, amount: drag.count }

  useEffect(() => {
    if (!IN_OVERLAY) return
    const frame = window.frameElement?.getBoundingClientRect()
    const ghost = { draft: carried, item, removing, x: drag.x + (frame?.left ?? 0), y: drag.y + (frame?.top ?? 0) }
    window.parent.postMessage({ kind: 'overlay:drag-ghost', ghost }, location.origin)
  })
  useEffect(
    () => () => {
      if (IN_OVERLAY) window.parent.postMessage({ kind: 'overlay:drag-ghost', ghost: null }, location.origin)
    },
    []
  )

  return (
    <>
      {!IN_OVERLAY && <CardGhost draft={carried} item={item} removing={removing} x={drag.x} y={drag.y} />}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-xl border border-border-card bg-secondary-bg/90 px-3 py-2 text-xs text-secondary-text shadow-lg backdrop-blur-xl">
        {drag.draft.amount > 1 && (
          <>
            <span className="font-semibold text-primary-text tabular-nums">
              {drag.count} of {drag.draft.amount}
            </span>
            <span className="h-4 w-px bg-border-card" />
          </>
        )}
        <span>
          Drop on{' '}
          <span className={drag.over !== null && drag.over !== drag.side ? 'font-semibold text-primary-text' : ''}>
            {drag.side === 'offering' ? 'You receive' : 'You give'} to move
          </span>
          , <span className={removing ? 'font-semibold text-status-error' : ''}>anywhere else to remove</span>
        </span>
        <span className="h-4 w-px bg-border-card" />
        {drag.draft.amount > 1 && (
          <span className="flex items-center gap-1.5">
            <Kbd>Scroll</Kbd> amount
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <Kbd>Esc</Kbd> cancel
        </span>
      </div>
    </>
  )
}

export function CalculatorScreen(): React.JSX.Element {
  const [drag, setDrag] = useState<DragState>(null)

  return (
    <div className="@container flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-[57px] shrink-0 items-center justify-between gap-3 border-b border-border-primary px-5">
        <h2 className="min-w-0 truncate text-sm font-semibold text-primary-text">Value Calculator</h2>
        <div className="flex shrink-0 items-center gap-3">
          <ScanControls />
          <div className="flex items-center gap-1.5 border-l border-border-primary pl-3">
            <TradeActions />
            <ShareButton />
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 [scrollbar-gutter:stable]"
      >
        <TradeSidePanel side="offering" drag={drag} setDrag={setDrag} />
        <TradeSidePanel side="requesting" drag={drag} setDrag={setDrag} />
        <SummaryBar />
        <InventorySuggestions />
      </div>
      {drag && <DragGhost drag={drag} />}
    </div>
  )
}
