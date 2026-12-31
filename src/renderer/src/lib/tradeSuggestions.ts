import { demandOrder, parseCashValue } from '@renderer/lib/itemValueUtils'
import type { UserInventoryItem } from '@renderer/lib/robloxInventoryApi'
import type { TradeItemDraft } from '@renderer/lib/tradeItemDraft'
import type { Item } from '@shared/item'

export interface Candidate {
  item: Item
  duped: boolean
  og: boolean
  value: number
  demand: number
  available: number
}

export interface Suggestion {
  picks: Candidate[]
  total: number
  diff: number
}

const OVERSHOOT = 1.25
const POOL_SIZE = 60

const demandRank = (demand: string | null): number => {
  const index = demandOrder.findIndex((level) => level.toLowerCase() === demand?.trim().toLowerCase())
  return index === -1 ? 0.5 : index / (demandOrder.length - 1)
}

export function inventoryCandidates(inventory: UserInventoryItem[], items: Item[], offering: TradeItemDraft[]): Candidate[] {
  const byId = new Map(items.map((item) => [item.id, item]))
  const offered = new Map(offering.map((d) => [`${d.id}:${d.duped}:${d.og}`, d.amount]))
  return inventory.flatMap((row) => {
    const item = byId.get(row.itemId)
    if (!item) return []
    const value = parseCashValue((row.duped ? item.duped_value : item.cash_value) ?? null)
    const available = row.count - (offered.get(`${row.itemId}:${row.duped}:${row.og}`) ?? 0)
    if (value <= 0 || available <= 0) return []
    return [{ item, duped: row.duped, og: row.og, value, demand: demandRank(row.duped ? item.duped_demand : item.demand), available }]
  })
}

export function suggestBalancing(candidates: Candidate[], gap: number, limit = 4): Suggestion[] {
  if (gap <= 0) return []
  const pool = candidates
    .filter((c) => c.value <= gap * OVERSHOOT)
    .sort((a, b) => b.value - a.value)
    .slice(0, POOL_SIZE)
  const options: { picks: Candidate[]; total: number; score: number }[] = []
  const add = (picks: Candidate[]): void => {
    const total = picks.reduce((sum, c) => sum + c.value, 0)
    if (total > gap * OVERSHOOT) return
    const demand = picks.reduce((sum, c) => sum + c.demand, 0) / picks.length
    const miss = total > gap ? ((total - gap) / gap) * 2 + 0.05 : (gap - total) / gap
    options.push({ picks, total, score: miss + demand * 0.03 + (picks.length - 1) * 0.02 })
  }
  pool.forEach((a, i) => {
    add([a])
    for (let j = i; j < pool.length; j++) {
      if (j === i && a.available < 2) continue
      add([a, pool[j]])
    }
  })
  options.sort((a, b) => a.score - b.score)
  const uses = new Map<Candidate, number>()
  const chosen: Suggestion[] = []
  for (const option of options) {
    if (chosen.length >= limit) break
    if (option.picks.some((c) => (uses.get(c) ?? 0) >= 2)) continue
    option.picks.forEach((c) => uses.set(c, (uses.get(c) ?? 0) + 1))
    chosen.push({ picks: option.picks, total: option.total, diff: option.total - gap })
  }
  return chosen
}
