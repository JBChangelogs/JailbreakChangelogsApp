import { createContext, useContext, useSyncExternalStore } from 'react'

export const PaneVisibleContext = createContext(true)

const subscribe = (onChange: () => void): (() => void) => {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}
const documentShown = (): boolean => document.visibilityState === 'visible'

export function usePaneActive(): boolean {
  const visible = useContext(PaneVisibleContext)
  const shown = useSyncExternalStore(subscribe, documentShown)
  return visible && shown
}
