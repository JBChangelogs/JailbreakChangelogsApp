import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction
} from 'react'
import { track } from '@renderer/lib/analytics'
import { refreshItems } from '@renderer/hooks/useItems'
import {
  getNavigationMode,
  setNavigationMode,
  type NavigationMode
} from '@renderer/lib/localPreferences'

export type TabType = 'messages' | 'trades' | 'tracker' | 'values' | 'calculator' | 'dupefinder' | 'tradehistory' | 'pity' | 'ogfinder' | 'servers' | 'inventory' | 'lfg' | 'home'

export const TAB_TYPES: readonly TabType[] = [
  'home',
  'messages',
  'trades',
  'tracker',
  'values',
  'calculator',
  'dupefinder',
  'ogfinder',
  'inventory',
  'tradehistory',
  'pity',
  'servers',
  'lfg'
]

export const SINGLE_INSTANCE_TABS: ReadonlySet<TabType> = new Set(['messages', 'trades', 'tracker'])

const USER_TABS: ReadonlySet<TabType> = new Set(['home', 'dupefinder', 'ogfinder', 'inventory', 'tradehistory'])

export interface Tab {
  id: string
  type: TabType
}

export interface TabBookmark {
  id: string
  type: TabType
  title: string
  state: Record<string, string>
}

export interface TabMeta {
  title?: string
  badge?: number
}

export type SplitSide = 'left' | 'right'

export interface TabSplit {
  left: string
  right: string
  ratio: number
}

interface TabsState {
  tabs: Tab[]
  activeId: string
  split?: TabSplit | null
}

interface TabsStateValue {
  tabs: Tab[]
  activeTab: Tab
  meta: Record<string, TabMeta>
  restorable: Tab[] | null
  bookmarks: TabBookmark[]
  split: TabSplit | null
  splitShown: boolean
  splitDrop: SplitSide | null
}

interface TabActionsValue {
  activate: (id: string) => void
  open: (type: TabType, options?: { newTab?: boolean }) => void
  close: (id: string) => void
  closeTabs: (ids: string[], fallbackId: string) => void
  replace: (id: string, type: TabType) => void
  restore: () => void
  dismissRestore: () => void
  move: (id: string, toIndex: number) => void
  setMeta: (id: string, meta: TabMeta) => void
  addBookmark: (tab: Tab, title: string) => void
  removeBookmark: (id: string) => void
  openBookmark: (bookmark: TabBookmark, replaceId: string) => void
  splitWith: (id: string, otherId: string, side: SplitSide) => void
  unsplit: () => void
  setSplitRatio: (ratio: number) => void
  setSplitDrop: (side: SplitSide | null) => void
}

interface NavigationModeValue {
  mode: NavigationMode
  setMode: (mode: NavigationMode) => void
}

export type RestoreTabsMode = 'auto' | 'ask' | 'off'

const RESTORE_TABS_MODES: readonly RestoreTabsMode[] = ['auto', 'ask', 'off']

interface TabPreferencesValue {
  newTabType: TabType
  startTabType: TabType
  restoreMode: RestoreTabsMode
  setNewTabType: (type: TabType) => void
  setStartTabType: (type: TabType) => void
  setRestoreMode: (mode: RestoreTabsMode) => void
}

const STORAGE_KEY = 'jbcl:tabs'
const TAB_STATE_PREFIX = 'jbcl:tab:'
const NEW_TAB_TYPE_KEY = 'jbcl:new-tab-type'
const START_TAB_TYPE_KEY = 'jbcl:start-tab-type'
const RESTORE_TABS_KEY = 'jbcl:restore-tabs'
const TAB_USAGE_KEY = 'jbcl:tab-usage'
const BOOKMARKS_KEY = 'jbcl:tab-bookmarks'

function readJson<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback
  } catch {
    return fallback
  }
}

export function getTabUsage(): Partial<Record<TabType, number>> {
  return readJson(TAB_USAGE_KEY, {})
}

function snapshotTabState(id: string): Record<string, string> {
  const prefix = `${TAB_STATE_PREFIX}${id}:`
  const state: Record<string, string> = {}
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix)) state[key.slice(prefix.length)] = localStorage.getItem(key) ?? ''
    }
  } catch {
  }
  return state
}

function writeTabState(id: string, state: Record<string, string>): void {
  try {
    for (const [name, value] of Object.entries(state)) localStorage.setItem(`${TAB_STATE_PREFIX}${id}:${name}`, value)
  } catch {
  }
}

function recordTabUse(type: TabType): void {
  if (type === 'home') return
  const usage = getTabUsage()
  usage[type] = (usage[type] ?? 0) + 1
  writePreference(TAB_USAGE_KEY, JSON.stringify(usage))
}

function readPreference<T extends string>(key: string, valid: readonly T[], fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return valid.includes(raw as T) ? (raw as T) : fallback
  } catch {
    return fallback
  }
}

function writePreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
  }
}

const createTab = (type: TabType): Tab => ({ id: crypto.randomUUID(), type })

export const MIN_SPLIT_RATIO = 0.25
export const MAX_SPLIT_RATIO = 0.75

function validSplit(split: TabSplit | null | undefined, tabs: Tab[]): TabSplit | null {
  if (!split || split.left === split.right) return null
  if (!tabs.some((tab) => tab.id === split.left) || !tabs.some((tab) => tab.id === split.right)) return null
  const ratio = Number.isFinite(split.ratio) ? Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, split.ratio)) : 0.5
  return { left: split.left, right: split.right, ratio }
}

function isTab(value: unknown): value is Tab {
  const tab = value as Partial<Tab> | null
  return typeof tab?.id === 'string' && TAB_TYPES.includes(tab.type as TabType)
}

function loadSaved(): TabsState | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { tabs?: unknown; activeId?: unknown; split?: TabSplit } | null
    const seen = new Set<TabType>()
    const tabs = (Array.isArray(parsed?.tabs) ? parsed.tabs : []).filter(isTab).filter((tab) => {
      if (SINGLE_INSTANCE_TABS.has(tab.type) && seen.has(tab.type)) return false
      seen.add(tab.type)
      return true
    })
    if (tabs.length) {
      const activeId = tabs.find((tab) => tab.id === parsed?.activeId)?.id ?? tabs[0].id
      return { tabs, activeId, split: validSplit(parsed?.split, tabs) }
    }
  } catch {
  }
  return null
}

function freshState(): TabsState {
  const first = createTab(readPreference(START_TAB_TYPE_KEY, TAB_TYPES, 'home'))
  return { tabs: [first], activeId: first.id }
}

function clearTabStates(keep: (id: string) => boolean): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(TAB_STATE_PREFIX)) continue
      const id = key.slice(TAB_STATE_PREFIX.length).split(':')[0]
      if (id !== 'global' && !keep(id)) localStorage.removeItem(key)
    }
  } catch {
  }
}

function clearTabState(id: string): void {
  clearTabStates((other) => other !== id)
}

function startup(): { state: TabsState; previous: TabsState | null } {
  const saved = loadSaved()
  const restoreMode = readPreference(RESTORE_TABS_KEY, RESTORE_TABS_MODES, 'ask')
  const tabsMode = getNavigationMode() === 'tabs'
  const savedIds = new Set(saved?.tabs.map((tab) => tab.id))
  clearTabStates((id) => savedIds.has(id) && !(tabsMode && restoreMode === 'off'))
  if (!saved || !tabsMode) return { state: saved ?? freshState(), previous: null }
  const restorable = saved.tabs.filter((tab) => tab.type !== 'home')
  if (restoreMode === 'auto') {
    if (restorable.length === 0) return { state: freshState(), previous: null }
    const activeId = restorable.some((tab) => tab.id === saved.activeId) ? saved.activeId : restorable[0].id
    return { state: { tabs: restorable, activeId, split: validSplit(saved.split, restorable) }, previous: null }
  }
  const state = freshState()
  if (restoreMode === 'off') return { state, previous: null }
  const openTypes = new Set(state.tabs.map((tab) => tab.type))
  const tabs = restorable.filter((tab) => USER_TABS.has(tab.type) || !openTypes.has(tab.type))
  if (tabs.length === 0) return { state, previous: null }
  return { state, previous: { tabs, activeId: saved.activeId } }
}

const TabsStateContext = createContext<TabsStateValue | null>(null)
const TabActionsContext = createContext<TabActionsValue | null>(null)
const NavigationModeContext = createContext<NavigationModeValue | null>(null)
const TabPreferencesContext = createContext<TabPreferencesValue | null>(null)

function usePreference<T extends string>(
  key: string,
  valid: readonly T[],
  fallback: T
): [T, (value: T) => void] {
  const [value, setValue] = useState(() => readPreference(key, valid, fallback))
  const set = useCallback(
    (next: T) => {
      setValue(next)
      writePreference(key, next)
    },
    [key]
  )
  return [value, set]
}

export function TabSettingsProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [mode, setModeState] = useState<NavigationMode>(getNavigationMode)
  const [newTabType, setNewTabType] = usePreference(NEW_TAB_TYPE_KEY, TAB_TYPES, 'home')
  const [startTabType, setStartTabType] = usePreference(START_TAB_TYPE_KEY, TAB_TYPES, 'home')
  const [restoreMode, setRestoreMode] = usePreference(RESTORE_TABS_KEY, RESTORE_TABS_MODES, 'ask')
  const setMode = useCallback((next: NavigationMode) => {
    setModeState(next)
    setNavigationMode(next)
  }, [])
  const modeValue = useMemo(() => ({ mode, setMode }), [mode, setMode])
  const preferences = useMemo(
    () => ({ newTabType, startTabType, restoreMode, setNewTabType, setStartTabType, setRestoreMode }),
    [newTabType, startTabType, restoreMode, setNewTabType, setStartTabType, setRestoreMode]
  )
  return (
    <NavigationModeContext.Provider value={modeValue}>
      <TabPreferencesContext.Provider value={preferences}>{children}</TabPreferencesContext.Provider>
    </NavigationModeContext.Provider>
  )
}

export function TabsProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [initial] = useState(startup)
  const [state, setState] = useState(initial.state)
  const [previous, setPrevious] = useState(initial.previous)
  const [meta, setMetaState] = useState<Record<string, TabMeta>>({})
  const [splitDrop, setSplitDrop] = useState<SplitSide | null>(null)
  const activeTab = state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0]
  const split = useMemo(() => validSplit(state.split, state.tabs), [state.split, state.tabs])
  const splitShown = Boolean(split && (split.left === activeTab.id || split.right === activeTab.id))

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
    }
  }, [state])

  const prevType = useRef(activeTab.type)
  useEffect(() => {
    if (prevType.current !== activeTab.type) {
      track('tab_view', { tab: activeTab.type, prev_tab: prevType.current })
      recordTabUse(activeTab.type)
    }
    prevType.current = activeTab.type
  }, [activeTab.type])

  const activate = useCallback((id: string) => {
    setState((s) => (s.activeId !== id && s.tabs.some((tab) => tab.id === id) ? { ...s, activeId: id } : s))
  }, [])

  const open = useCallback((type: TabType, options?: { newTab?: boolean }) => {
    setState((s) => {
      const existing = (!options?.newTab || SINGLE_INSTANCE_TABS.has(type)) && s.tabs.find((tab) => tab.type === type)
      if (existing) return { ...s, activeId: existing.id }
      const tab = createTab(type)
      return { ...s, tabs: [...s.tabs, tab], activeId: tab.id }
    })
  }, [])

  const close = useCallback((id: string) => {
    setState((s) => {
      const index = s.tabs.findIndex((tab) => tab.id === id)
      if (index === -1) return s
      if (s.tabs.length === 1) {
        if (s.tabs[0].type === 'home') return s
        const home = createTab('home')
        return { tabs: [home], activeId: home.id }
      }
      const tabs = s.tabs.filter((tab) => tab.id !== id)
      const partner = s.split && (s.split.left === id ? s.split.right : s.split.right === id ? s.split.left : null)
      const fallback = partner ?? tabs[Math.min(index, tabs.length - 1)].id
      return { tabs, activeId: s.activeId === id ? fallback : s.activeId, split: validSplit(s.split, tabs) }
    })
    setMetaState(({ [id]: _, ...rest }) => rest)
    clearTabState(id)
  }, [])

  const closeTabs = useCallback((ids: string[], fallbackId: string) => {
    const closing = new Set(ids)
    setState((s) => {
      const tabs = s.tabs.filter((tab) => !closing.has(tab.id))
      if (tabs.length === 0 || tabs.length === s.tabs.length) return s
      return { tabs, activeId: closing.has(s.activeId) ? fallbackId : s.activeId, split: validSplit(s.split, tabs) }
    })
    setMetaState((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !closing.has(id))))
    clearTabStates((id) => !closing.has(id))
  }, [])

  const replace = useCallback((id: string, type: TabType) => {
    setState((s) => {
      const existing = SINGLE_INSTANCE_TABS.has(type) && s.tabs.find((tab) => tab.type === type)
      if (existing) {
        const tabs = s.tabs.filter((tab) => tab.id !== id)
        const next = tabs.length ? tabs : s.tabs
        return { tabs: next, activeId: existing.id, split: validSplit(s.split, next) }
      }
      return { ...s, tabs: s.tabs.map((tab) => (tab.id === id ? { ...tab, type } : tab)) }
    })
  }, [])

  const restore = useCallback(() => {
    if (!previous) return
    setState((s) => {
      const tabs = previous.tabs.filter(
        (tab) => !SINGLE_INSTANCE_TABS.has(tab.type) || !s.tabs.some((open) => open.type === tab.type)
      )
      const kept = s.tabs.filter((tab) => tab.type !== 'home')
      const next = [...kept, ...tabs]
      if (next.length === 0) return s
      const activeId = tabs.some((tab) => tab.id === previous.activeId)
        ? previous.activeId
        : next.some((tab) => tab.id === s.activeId)
          ? s.activeId
          : next[0].id
      return { tabs: next, activeId, split: validSplit(s.split, next) }
    })
    setPrevious(null)
  }, [previous])

  const dismissRestore = useCallback(() => {
    if (!previous) return
    const dropped = new Set(previous.tabs.map((tab) => tab.id))
    clearTabStates((id) => !dropped.has(id))
    setPrevious(null)
  }, [previous])

  const move = useCallback((id: string, toIndex: number) => {
    setState((s) => {
      const from = s.tabs.findIndex((tab) => tab.id === id)
      if (from === -1 || from === toIndex || toIndex < 0 || toIndex >= s.tabs.length) return s
      const tabs = [...s.tabs]
      tabs.splice(toIndex, 0, ...tabs.splice(from, 1))
      return { ...s, tabs }
    })
  }, [])

  const setMeta = useCallback((id: string, patch: TabMeta) => {
    setMetaState((prev) => {
      const current = prev[id] ?? {}
      const changed = (Object.keys(patch) as (keyof TabMeta)[]).some((key) => current[key] !== patch[key])
      return changed ? { ...prev, [id]: { ...current, ...patch } } : prev
    })
  }, [])

  const [bookmarks, setBookmarks] = useState<TabBookmark[]>(() =>
    readJson<TabBookmark[]>(BOOKMARKS_KEY, []).filter((b) => typeof b?.id === 'string' && TAB_TYPES.includes(b.type))
  )
  useEffect(() => writePreference(BOOKMARKS_KEY, JSON.stringify(bookmarks)), [bookmarks])

  const addBookmark = useCallback((tab: Tab, title: string) => {
    const bookmark = { id: crypto.randomUUID(), type: tab.type, title, state: snapshotTabState(tab.id) }
    setBookmarks((prev) => [...prev, bookmark])
  }, [])

  const removeBookmark = useCallback((id: string) => {
    setBookmarks((prev) => prev.filter((bookmark) => bookmark.id !== id))
  }, [])

  const openBookmark = useCallback(
    (bookmark: TabBookmark, replaceId: string) => {
      clearTabState(replaceId)
      writeTabState(replaceId, bookmark.state)
      if (bookmark.type === 'values' || bookmark.type === 'calculator') void refreshItems()
      replace(replaceId, bookmark.type)
    },
    [replace]
  )

  const splitWith = useCallback((id: string, otherId: string, side: SplitSide) => {
    setState((s) => {
      if (id === otherId || !s.tabs.some((tab) => tab.id === id) || !s.tabs.some((tab) => tab.id === otherId)) return s
      const ratio = s.split?.ratio ?? 0.5
      const next = side === 'right' ? { left: otherId, right: id, ratio } : { left: id, right: otherId, ratio }
      return { ...s, activeId: id, split: next }
    })
  }, [])

  const unsplit = useCallback(() => setState((s) => (s.split ? { ...s, split: null } : s)), [])

  const setSplitRatio = useCallback((ratio: number) => {
    setState((s) => (s.split ? { ...s, split: { ...s.split, ratio: Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio)) } } : s))
  }, [])

  const restorable = previous?.tabs ?? null
  const stateValue = useMemo(
    () => ({ tabs: state.tabs, activeTab, meta, restorable, bookmarks, split, splitShown, splitDrop }),
    [state.tabs, activeTab, meta, restorable, bookmarks, split, splitShown, splitDrop]
  )
  const actions = useMemo(
    () => ({ activate, open, close, closeTabs, replace, restore, dismissRestore, move, setMeta, addBookmark, removeBookmark, openBookmark, splitWith, unsplit, setSplitRatio, setSplitDrop }),
    [activate, open, close, closeTabs, replace, restore, dismissRestore, move, setMeta, addBookmark, removeBookmark, openBookmark, splitWith, unsplit, setSplitRatio]
  )
  return (
    <TabActionsContext.Provider value={actions}>
      <TabSettingsProvider>
        <TabsStateContext.Provider value={stateValue}>{children}</TabsStateContext.Provider>
      </TabSettingsProvider>
    </TabActionsContext.Provider>
  )
}

function useRequired<T>(context: React.Context<T | null>): T {
  const ctx = useContext(context)
  if (!ctx) throw new Error('Tab hooks must be used within a TabsProvider')
  return ctx
}

export function useTabs(): TabsStateValue & TabActionsValue {
  return { ...useRequired(TabsStateContext), ...useRequired(TabActionsContext) }
}

export function useTabActions(): TabActionsValue {
  return useRequired(TabActionsContext)
}

export function useOptionalTabActions(): TabActionsValue | null {
  return useContext(TabActionsContext)
}

export function useNavigationMode(): NavigationModeValue {
  return useRequired(NavigationModeContext)
}

export function useTabPreferences(): TabPreferencesValue {
  return useRequired(TabPreferencesContext)
}

const TabIdContext = createContext('global')

export function TabScope({ id, children }: { id: string; children: React.ReactNode }): React.JSX.Element {
  return <TabIdContext.Provider value={id}>{children}</TabIdContext.Provider>
}

export function useTabId(): string {
  return useContext(TabIdContext)
}

export function useTabState<T>(name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const key = `${TAB_STATE_PREFIX}${useContext(TabIdContext)}:${name}`
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      if (raw !== null) return JSON.parse(raw) as T
    } catch {
    }
    return initial
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
    }
  }, [key, value])
  return [value, setValue]
}

export function useTabSet<T extends string>(name: string): [Set<T>, (value: T) => void, () => void] {
  const [values, setValues] = useTabState<T[]>(name, [])
  const set = useMemo(() => new Set(values), [values])
  const toggle = useCallback(
    (value: T) => setValues((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value])),
    [setValues]
  )
  const clear = useCallback(() => setValues([]), [setValues])
  return [set, toggle, clear]
}

export function useTabTitle(title: string | undefined): void {
  const id = useContext(TabIdContext)
  const setMeta = useOptionalTabActions()?.setMeta
  useEffect(() => setMeta?.(id, { title }), [id, title, setMeta])
}
