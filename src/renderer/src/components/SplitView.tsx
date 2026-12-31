import { useTabs } from '@renderer/contexts/TabsContext'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

export function SplitDivider(): React.JSX.Element {
  const { setSplitRatio, unsplit } = useTabs()

  const startDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    const handle = e.currentTarget
    const container = handle.parentElement?.parentElement
    if (!container) return
    e.preventDefault()
    handle.setPointerCapture(e.pointerId)
    const rect = container.getBoundingClientRect()
    const previous = { cursor: document.body.style.cursor, select: document.body.style.userSelect }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    const onMove = (ev: PointerEvent): void => setSplitRatio((ev.clientX - rect.left) / rect.width)
    const onEnd = (): void => {
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onEnd)
      handle.removeEventListener('pointercancel', onEnd)
      document.body.style.cursor = previous.cursor
      document.body.style.userSelect = previous.select
    }
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onEnd)
    handle.addEventListener('pointercancel', onEnd)
  }

  return (
    <div style={{ order: 1 }} className="group relative z-30 w-px shrink-0 bg-border-primary @max-[40rem]/split:hidden">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize split view"
        onPointerDown={startDrag}
        onDoubleClick={() => setSplitRatio(0.5)}
        className="absolute inset-y-0 -left-1.5 w-3 cursor-col-resize transition-colors group-hover:bg-button-info/30"
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Close split view"
            onClick={unsplit}
            className="absolute top-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-border-primary bg-secondary-bg text-tertiary-text opacity-0 transition-opacity group-hover:opacity-100 hover:text-primary-text focus-visible:opacity-100"
          >
            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">Close split view</TooltipContent>
      </Tooltip>
    </div>
  )
}

export function SplitDropOverlay(): React.JSX.Element | null {
  const { splitDrop } = useTabs()
  if (!splitDrop) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex gap-2 p-2">
      {(['left', 'right'] as const).map((side) => (
        <div
          key={side}
          className={`flex flex-1 items-center justify-center rounded-xl border-2 border-dashed text-sm font-semibold transition-colors ${
            splitDrop === side
              ? 'border-button-info bg-button-info/15 text-primary-text'
              : 'border-transparent text-transparent'
          }`}
        >
          Open on the {side}
        </div>
      ))}
    </div>
  )
}
