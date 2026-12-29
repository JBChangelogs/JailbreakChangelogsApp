export interface TrackerUpdate<TData> {
  full: boolean
  set: Record<string, TData>
  removed: string[]
}

export function applyTrackerUpdate<TData>(entries: Map<string, TData>, update: TrackerUpdate<TData>): TData[] {
  if (update.full) entries.clear()
  for (const [key, entry] of Object.entries(update.set)) entries.set(key, entry)
  for (const key of update.removed) entries.delete(key)
  const timestampOf = (entry: TData): number => (entry as { timestamp?: number }).timestamp ?? 0
  return [...entries.values()].sort((a, b) => timestampOf(b) - timestampOf(a))
}
