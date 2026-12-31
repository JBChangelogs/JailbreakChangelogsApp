import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Button } from '@renderer/components/ui/button'
import { cn } from '@renderer/lib/utils'
import { usePaneActive } from '@renderer/hooks/usePaneActive'
import { robberyMarkerToDisplayName } from '@renderer/lib/robberyUtils'
import type { RobberyData } from '@shared/robbery'
import { RobberyMarkerDisc, RobberyMarkerIcon } from './RobberyMarkerIcon'
import {
  buildMovers,
  clusterMarkers,
  FIXED_ROBBERIES,
  getMoverPosition,
  getRoutePoints,
  getRouteStatus,
  getSelectedMovers,
  getTruckPosition,
  robberyKey,
  ROUTE_COLORS,
  ROUTE_DURATIONS,
  toMapFraction,
  type Mover,
  type Point,
  type RouteKey
} from './mapMarkers'

const MAP_URL = 'https://jailbreakchangelogs.com/api/robbery-map'
const MIN_ZOOM = 1
const MAX_ZOOM = 10
const LABEL_ZOOM = 1.5
const LABEL_SPACE = 24
const CLUSTER_DISTANCE = 46
const REGROUP_INTERVAL = 250
const MOVER_TICK_MS = 100
const PAN_STEP = 60
const GLIDE_TIME = 70

const ROUTE_LINES = (Object.keys(ROUTE_COLORS) as RouteKey[]).map((kind) => ({
  kind,
  points: getRoutePoints(kind)
    .map(([x, z]) =>
      toMapFraction([x, z])
        .map((value) => (value * 1000).toFixed(1))
        .join(',')
    )
    .join(' ')
}))

const MARKER_CLASS =
  'focus-visible:ring-border-focus absolute top-0 left-0 flex cursor-pointer items-center justify-center gap-1 rounded-full border-2 text-sm font-bold tabular-nums shadow-md hover:z-20 hover:ring-4 hover:ring-white/60 focus-visible:z-20 focus-visible:ring-4 focus-visible:outline-none'
const SELECTED_CLASS = 'z-20 ring-4 ring-white'

const fixedKey = (marker: string): string => `fixed-${marker}`

interface Selection {
  key: string
  title: string
  icon: ReactNode
  ids: readonly string[] | null
  names?: readonly string[]
}

interface ServerItem {
  key: string
  mover?: Mover
  robbery: RobberyData
}

function Svg({ d }: { d: string }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}

function MoverStatus({ mover }: { mover: Mover }): React.JSX.Element {
  const [now, setNow] = useState(() => Date.now() / 1000)
  const moving = !('at' in mover)
  useEffect(() => {
    if (!moving) return undefined
    const interval = setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => clearInterval(interval)
  }, [moving])

  if ('at' in mover) return <>{mover.status}</>
  const { kind, born } = mover.route
  const progress = Math.min(100, Math.max(0, ((now - born) / ROUTE_DURATIONS[kind]) * 100))
  return (
    <>
      {getRouteStatus(kind, now - born)}
      <span
        role="progressbar"
        aria-label="Route progress"
        aria-valuenow={Math.round(progress)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="block h-1 flex-1 overflow-hidden rounded-full bg-quaternary-bg"
      >
        <span className="block h-full" style={{ width: `${progress}%`, backgroundColor: mover.color }} />
      </span>
    </>
  )
}

function ServerList({
  items,
  renderRobbery
}: {
  items: ServerItem[]
  renderRobbery: (robbery: RobberyData) => ReactNode
}): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (index) => items[index].key,
    estimateSize: () => 190,
    overscan: 3,
    gap: 12
  })

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
      {items.length === 0 && (
        <p className="px-4 py-10 text-center text-sm text-secondary-text">
          These have ended or left the map. Pick another marker to see its servers.
        </p>
      )}
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => {
          const { mover, robbery } = items[row.index]
          return (
            <div
              key={row.key}
              data-index={row.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              {mover && (
                <p className="mb-1.5 flex items-center gap-3 text-xs tabular-nums text-secondary-text">
                  <MoverStatus mover={mover} />
                </p>
              )}
              {renderRobbery(robbery)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function RobberyMap({
  robberies,
  selectedTypes,
  renderRobbery
}: {
  robberies: readonly RobberyData[]
  selectedTypes: ReadonlySet<string>
  renderRobbery: (robbery: RobberyData) => ReactNode
}): React.JSX.Element {
  const stageRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const elementsRef = useRef(new Map<string, HTMLElement>())
  const viewRef = useRef({ x: 0, y: 0, zoom: 1, size: 0 })
  const glideRef = useRef<{ zoom: number; left: number; top: number } | null>(null)
  const frameRef = useRef(0)
  const paintRef = useRef<() => void>(() => {})
  const active = usePaneActive()
  const [groups, setGroups] = useState<string[][]>([])
  const [selection, setSelection] = useState<Selection | null>(null)

  const moversById = useMemo(() => new Map(buildMovers(robberies).map((mover) => [mover.id, mover])), [robberies])
  const fixedServers = useMemo(() => {
    const byMarker = new Map<string, RobberyData[]>()
    for (const robbery of robberies) {
      if (!(robbery.marker_name in FIXED_ROBBERIES) || getTruckPosition(robbery)) continue
      const servers = byMarker.get(robbery.marker_name)
      if (servers) servers.push(robbery)
      else byMarker.set(robbery.marker_name, [robbery])
    }
    return byMarker
  }, [robberies])
  const selected = selection?.ids
    ? getSelectedMovers(moversById.values(), new Set(groups.flat()), selection.ids, selection.names ?? [])
    : null
  const selectedIds = new Set(selected?.movers.map(({ id }) => id))
  const visibleRoutes = new Set<RouteKey>()
  for (const mover of moversById.values()) {
    if ('route' in mover && (selectedIds.has(mover.id) || selectedTypes.has(mover.robbery.marker_name))) {
      visibleRoutes.add(mover.route.kind)
    }
  }

  const latestRef = useRef({ moversById, groups })

  const place = useCallback(() => {
    const stage = stageRef.current
    const world = worldRef.current
    if (!stage || !world) return
    const { x, y, zoom, size } = viewRef.current
    const { moversById, groups } = latestRef.current
    const now = Date.now() / 1000
    const setPosition = (key: string, point: Point, lift = 0): void => {
      const element = elementsRef.current.get(key)
      if (!element) return
      const [fx, fy] = toMapFraction(point)
      element.style.transform = `translate(${x + fx * size * zoom}px, ${y + fy * size * zoom - lift}px) translate(-50%, -50%)`
    }

    world.style.width = world.style.height = `${size}px`
    world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`
    world.style.setProperty('--line-scale', String(1 / zoom))
    stage.toggleAttribute('data-labels', zoom >= LABEL_ZOOM)

    for (const [marker, { at, lift }] of Object.entries(FIXED_ROBBERIES)) {
      const labelSpace = lift && zoom >= LABEL_ZOOM ? LABEL_SPACE : 0
      setPosition(fixedKey(marker), at, (lift ?? 0) + labelSpace)
    }
    for (const [id] of groups) {
      const mover = moversById.get(id)
      const position = mover && getMoverPosition(mover, now)
      if (position) setPosition(id, position)
    }
  }, [])

  const regroup = useCallback(() => {
    const { zoom, size } = viewRef.current
    if (size === 0) return
    const now = Date.now() / 1000
    const markers: { id: string; type: string; x: number; y: number }[] = []
    for (const mover of latestRef.current.moversById.values()) {
      const position = getMoverPosition(mover, now)
      if (!position) continue
      const [fx, fy] = toMapFraction(position)
      markers.push({ id: mover.id, type: mover.type, x: fx * size * zoom, y: fy * size * zoom })
    }
    const next = clusterMarkers(markers, CLUSTER_DISTANCE)
    setGroups((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next))
  }, [])

  useLayoutEffect(() => {
    latestRef.current = { moversById, groups }
    regroup()
    place()
  }, [moversById, groups, regroup, place])

  const moveView = useCallback((x: number, y: number, zoom: number) => {
    const stage = stageRef.current
    if (!stage) return
    const { size } = viewRef.current
    const keepCentered = (value: number, length: number): number =>
      Math.min(length / 2, Math.max(length / 2 - size * zoom, value))
    viewRef.current = { x: keepCentered(x, stage.clientWidth), y: keepCentered(y, stage.clientHeight), zoom, size }
    paintRef.current()
  }, [])

  const zoomAt = useCallback(
    (factor: number, left: number, top: number) => {
      const { x, y, zoom } = viewRef.current
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor))
      const ratio = nextZoom / zoom
      moveView(left - (left - x) * ratio, top - (top - y) * ratio, nextZoom)
      regroup()
    },
    [moveView, regroup]
  )

  const glide = useCallback(
    (factor: number, left: number, top: number) => {
      const from = glideRef.current?.zoom ?? viewRef.current.zoom
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, from * factor))
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) zoomAt(zoom / viewRef.current.zoom, left, top)
      else {
        glideRef.current = { zoom, left, top }
        paintRef.current()
      }
    },
    [zoomAt]
  )

  const zoomFromCenter = (factor: number): void => {
    const stage = stageRef.current
    if (stage) glide(factor, stage.clientWidth / 2, stage.clientHeight / 2)
  }

  const fit = useCallback(() => {
    const stage = stageRef.current
    if (!stage) return
    const { clientWidth, clientHeight } = stage
    const size = Math.min(clientWidth / 0.7, clientHeight / 0.86)
    viewRef.current = { x: clientWidth / 2 - 0.52 * size, y: clientHeight / 2 - 0.56 * size, zoom: 1, size }
    glideRef.current = null
    regroup()
    place()
  }, [regroup, place])

  useLayoutEffect(() => {
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(stageRef.current!)
    return () => observer.disconnect()
  }, [fit])

  useEffect(() => {
    let lastRegroup = 0
    let lastTime = 0
    const tick = (time: number): void => {
      frameRef.current = 0
      const elapsed = Math.min(50, lastTime ? time - lastTime : 16)
      lastTime = time
      const target = glideRef.current
      if (target) {
        const remaining = target.zoom / viewRef.current.zoom
        if (Math.abs(remaining - 1) < 0.002) {
          glideRef.current = null
          zoomAt(remaining, target.left, target.top)
        } else {
          zoomAt(remaining ** (1 - Math.exp(-elapsed / GLIDE_TIME)), target.left, target.top)
        }
      }
      if (time - lastRegroup > REGROUP_INTERVAL) {
        lastRegroup = time
        regroup()
      }
      place()
      if (glideRef.current) paintRef.current()
      else lastTime = 0
    }
    paintRef.current = () => {
      if (!frameRef.current) frameRef.current = requestAnimationFrame(tick)
    }
    paintRef.current()
    return () => {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
      paintRef.current = () => {}
    }
  }, [regroup, place, zoomAt])

  const hasRoutes = useMemo(() => [...moversById.values()].some((mover) => 'route' in mover), [moversById])
  useEffect(() => {
    if (!active || !hasRoutes) return undefined
    const interval = setInterval(() => paintRef.current(), MOVER_TICK_MS)
    return () => clearInterval(interval)
  }, [active, hasRoutes])

  useEffect(() => {
    const stage = stageRef.current!
    const controller = new AbortController()
    const { signal } = controller
    let drag: { left: number; top: number; moved: boolean } | null = null

    stage.addEventListener(
      'wheel',
      (event) => {
        const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? stage.clientHeight : 1
        const delta = event.deltaY * unit
        if (delta === 0) return
        event.preventDefault()
        const rect = stage.getBoundingClientRect()
        const step = delta * (event.ctrlKey ? 0.01 : 0.0025)
        glide(Math.exp(-Math.min(0.5, Math.max(-0.5, step))), event.clientX - rect.left, event.clientY - rect.top)
      },
      { passive: false, signal }
    )
    stage.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button !== 0 || (event.target as Element).closest('button')) return
        drag = { left: event.clientX, top: event.clientY, moved: false }
        glideRef.current = null
        stage.setPointerCapture(event.pointerId)
      },
      { signal }
    )
    stage.addEventListener(
      'pointermove',
      (event) => {
        if (!drag) return
        const dx = event.clientX - drag.left
        const dy = event.clientY - drag.top
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) <= 3) return
        drag = { left: event.clientX, top: event.clientY, moved: true }
        stage.setAttribute('data-dragging', '')
        const { x, y, zoom } = viewRef.current
        moveView(x + dx, y + dy, zoom)
      },
      { signal }
    )
    const endDrag = (): void => {
      if (drag && !drag.moved) setSelection(null)
      drag = null
      stage.removeAttribute('data-dragging')
    }
    stage.addEventListener('pointerup', endDrag, { signal })
    stage.addEventListener('pointercancel', endDrag, { signal })
    stage.addEventListener(
      'dblclick',
      (event) => {
        if ((event.target as Element).closest('button')) return
        const rect = stage.getBoundingClientRect()
        glide(2, event.clientX - rect.left, event.clientY - rect.top)
      },
      { signal }
    )
    return () => controller.abort()
  }, [moveView, glide])

  useEffect(() => {
    if (!selection) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) setSelection(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selection])

  const handleStageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return
    const { x, y, zoom } = viewRef.current
    if (event.key === 'ArrowLeft') moveView(x + PAN_STEP, y, zoom)
    else if (event.key === 'ArrowRight') moveView(x - PAN_STEP, y, zoom)
    else if (event.key === 'ArrowUp') moveView(x, y + PAN_STEP, zoom)
    else if (event.key === 'ArrowDown') moveView(x, y - PAN_STEP, zoom)
    else if (event.key === '+' || event.key === '=') zoomFromCenter(1.4)
    else if (event.key === '-') zoomFromCenter(1 / 1.4)
    else return
    event.preventDefault()
  }

  const register = (key: string) => (element: HTMLElement | null) => {
    if (element) elementsRef.current.set(key, element)
    else elementsRef.current.delete(key)
  }

  let items: ServerItem[] = []
  let note: string | undefined
  if (selection) {
    if (selected) {
      items = selected.movers.map((mover) => ({ key: mover.id, mover, robbery: mover.robbery }))
      if (selected.isFallback && items.length > 0) note = 'The one you picked has ended or left the map. Here are the others.'
    } else {
      items = (fixedServers.get(selection.key) ?? []).map((robbery) => ({ key: robberyKey(robbery), robbery }))
      note = FIXED_ROBBERIES[selection.key].note
    }
  }
  const isEmpty = fixedServers.size === 0 && groups.length === 0

  return (
    <div className="relative flex h-full min-h-0 flex-1">
      <div
        ref={stageRef}
        role="group"
        aria-label="Robbery map. Use the arrow keys to pan and plus or minus to zoom."
        tabIndex={0}
        onKeyDown={handleStageKeyDown}
        className="group/map relative isolate h-full min-w-0 flex-1 cursor-grab touch-none overflow-clip bg-[rgb(64,133,177)] select-none focus-visible:outline-none data-dragging:cursor-grabbing"
      >
        <div ref={worldRef} className="pointer-events-none absolute top-0 left-0 origin-top-left">
          <img
            src={MAP_URL}
            alt=""
            draggable={false}
            className="absolute inset-0 size-full"
            style={{ filter: 'brightness(0.8)' }}
          />
          <svg
            viewBox="0 0 1000 1000"
            aria-hidden="true"
            className="absolute inset-0 size-full overflow-visible fill-none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {ROUTE_LINES.filter(({ kind }) => visibleRoutes.has(kind)).map(({ kind, points }) => (
              <g key={kind}>
                <polyline
                  points={points}
                  stroke="black"
                  strokeOpacity={0.4}
                  style={{ strokeWidth: 'calc(7px * var(--line-scale, 1))' }}
                  vectorEffect="non-scaling-stroke"
                />
                <polyline
                  points={points}
                  stroke={ROUTE_COLORS[kind]}
                  style={{ strokeWidth: 'calc(3.5px * var(--line-scale, 1))' }}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
          </svg>
        </div>

        {Array.from(fixedServers, ([marker, servers]) => {
          const name = robberyMarkerToDisplayName(marker, servers[0].name)
          return (
            <button
              key={marker}
              ref={register(fixedKey(marker))}
              data-map-marker="fixed"
              type="button"
              aria-label={`${name}, ${servers.length} ${servers.length === 1 ? 'server' : 'servers'}`}
              onClick={() =>
                setSelection({ key: marker, title: name, icon: <RobberyMarkerDisc markerName={marker} name={name} />, ids: null })
              }
              className={cn(
                MARKER_CLASS,
                'group/marker z-10 h-8 bg-secondary-bg pr-2.5 pl-1.5 text-primary-text',
                selection?.key === marker && SELECTED_CLASS
              )}
              style={{ borderColor: FIXED_ROBBERIES[marker].color }}
            >
              <RobberyMarkerIcon markerName={marker} name={name} className="size-5 bg-primary-text" />
              {servers.length}
              <span className="pointer-events-none absolute top-full left-1/2 mt-1 hidden -translate-x-1/2 rounded bg-primary-bg/90 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-primary-text group-hover/marker:block group-focus-visible/marker:block group-data-labels/map:block">
                {name}
              </span>
            </button>
          )
        })}

        {groups.map((ids) => {
          const movers = ids.flatMap((id) => moversById.get(id) ?? [])
          const mover = movers[0]
          if (!mover) return null
          const title = movers.every(({ name }) => name === mover.name) ? mover.name : 'Trains'
          const other = movers.find(({ color }) => color !== mover.color)
          return (
            <button
              key={ids[0]}
              ref={register(ids[0])}
              data-map-marker="mover"
              type="button"
              aria-label={`${title}, ${movers.length} ${movers.length === 1 ? 'server' : 'servers'}`}
              onClick={() =>
                setSelection({
                  key: ids[0],
                  title,
                  icon: <RobberyMarkerDisc markerName={mover.robbery.marker_name} name={mover.name} />,
                  ids,
                  names: movers.map(({ name }) => name)
                })
              }
              className={cn(
                MARKER_CLASS,
                'z-5 h-7 min-w-7 border-black/50 text-black',
                movers.length > 1 && 'pr-2 pl-1',
                ids.some((id) => selectedIds.has(id)) && SELECTED_CLASS
              )}
              style={{
                background: other ? `linear-gradient(110deg, ${mover.color} 50%, ${other.color} 50%)` : mover.color
              }}
            >
              <RobberyMarkerIcon markerName={mover.robbery.marker_name} name={mover.name} className="size-4.5 bg-black" />
              {movers.length > 1 && movers.length}
            </button>
          )
        })}

        {isEmpty && (
          <p className="pointer-events-none absolute top-4 left-1/2 z-30 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-lg bg-primary-bg/90 px-4 py-2 text-center text-sm text-primary-text">
            No servers match these filters right now.
          </p>
        )}

        <div className="absolute right-3 bottom-3 z-30 flex flex-col gap-1.5">
          <Button variant="secondary" size="icon" aria-label="Zoom in" onClick={() => zoomFromCenter(1.6)}>
            <Svg d="M12 5v14M5 12h14" />
          </Button>
          <Button variant="secondary" size="icon" aria-label="Zoom out" onClick={() => zoomFromCenter(1 / 1.6)}>
            <Svg d="M5 12h14" />
          </Button>
          <Button variant="secondary" size="icon" aria-label="Reset map" onClick={fit}>
            <Svg d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
          </Button>
        </div>
      </div>

      {selection && (
        <section
          aria-label={`${selection.title} servers`}
          className="flex w-80 shrink-0 flex-col border-l border-border-primary bg-primary-bg"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-border-primary px-3 py-2">
            {selection.icon}
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-semibold text-primary-text">{selection.title}</h2>
              <p className="text-xs tabular-nums text-secondary-text">
                {items.length} {items.length === 1 ? 'server' : 'servers'}
              </p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Close servers" onClick={() => setSelection(null)}>
              <Svg d="M18 6 6 18M6 6l12 12" />
            </Button>
          </div>
          {note && <p className="shrink-0 border-b border-border-primary px-3 py-2 text-xs text-secondary-text">{note}</p>}
          <ServerList key={selection.key} items={items} renderRobbery={renderRobbery} />
        </section>
      )}
    </div>
  )
}
