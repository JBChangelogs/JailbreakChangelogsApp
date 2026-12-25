import type { RobberyData } from '@shared/robbery'

export const JAILBREAK_PLACE_ID = '606849621'

export function buildRobloxServerDeepLink(jobId: string): string {
  return `roblox://experiences/start?placeId=${JAILBREAK_PLACE_ID}&gameInstanceId=${jobId}`
}

export function buildRobloxGameDeepLink(placeId: string, jobId: string | null): string {
  return jobId
    ? `roblox://experiences/start?placeId=${placeId}&gameInstanceId=${jobId}`
    : `roblox://experiences/start?placeId=${placeId}`
}

export function formatServerTime(serverTime: number): string {
  const hours24 = Math.floor(serverTime)
  const minutes = Math.floor((serverTime % 1) * 60)
  const period = hours24 >= 12 ? 'PM' : 'AM'
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  return `${hours12.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ${period}`
}

export function isValidCasinoCode(code: string | null | undefined): boolean {
  return typeof code === 'string' && /^\d+$/.test(code.trim())
}

export function getRobberyDetail({ marker_name, metadata }: RobberyData): { kind: 'gems' | 'floor'; text: string } | null {
  if (marker_name === 'Tomb') {
    const { gems_left, gems_total } = metadata ?? {}
    return Number.isInteger(gems_left) && Number.isInteger(gems_total)
      ? { kind: 'gems', text: `${gems_left} of ${gems_total} gems left` }
      : null
  }
  if (marker_name !== 'Bank') return null
  const name = /^\d+([A-Z][A-Za-z]+)$/.exec(metadata?.floor ?? '')?.[1]
  return name ? { kind: 'floor', text: name.replace(/([a-z])([A-Z])/g, '$1 $2') } : null
}

export function robberyMarkerToImageName(markerName: string): string {
  return markerName === 'MoneyTruck' ? 'Bank Truck' : markerName
}

export function robberyMarkerToDisplayName(markerName: string, apiName: string): string {
  return markerName === 'MoneyTruck' ? 'Bank Truck' : apiName
}

export function robberyImageUrl(markerName: string): string {
  return `https://assets.jailbreakchangelogs.com/assets/images/robberies/${robberyMarkerToImageName(markerName)}.webp`
}

export const ROBBERY_TYPES: readonly { markerName: string; name: string }[] = [
  { markerName: 'Bank', name: 'Bank' },
  { markerName: 'CargoPlane', name: 'Cargo Plane' },
  { markerName: 'CargoShip', name: 'Cargo Ship' },
  { markerName: 'Casino', name: 'Crown Jewel' },
  { markerName: 'Dealership', name: 'Dealership' },
  { markerName: 'Jewelry', name: 'Jewelry Store' },
  { markerName: 'Grocery', name: 'Grocery Store' },
  { markerName: 'Mansion', name: 'Mansion' },
  { markerName: 'MoneyTruck', name: 'Bank Truck' },
  { markerName: 'Museum', name: 'Museum' },
  { markerName: 'OilRig', name: 'Oil Rig' },
  { markerName: 'PowerPlant', name: 'Power Plant' },
  { markerName: 'Tomb', name: 'Tomb' },
  { markerName: 'TrainCargo', name: 'Cargo Train' },
  { markerName: 'TrainPassenger', name: 'Passenger Train' }
].slice().sort((a, b) => a.name.localeCompare(b.name))

export const ROBBERY_COMBOS = [
  { id: 'museum-power', label: 'Museum + Power', types: ['Museum', 'PowerPlant'] },
  { id: 'jewelry-power', label: 'Jewelry + Power', types: ['Jewelry', 'PowerPlant'] }
] as const

export function comboServerIds(robberies: readonly RobberyData[], types: readonly string[]): Set<string> {
  const byServer = new Map<string, Set<string>>()
  for (const robbery of robberies) {
    if (robbery.status !== 1 && robbery.status !== 2) continue
    const serverId = robbery.server?.job_id || robbery.job_id
    if (!serverId || !types.includes(robbery.marker_name)) continue
    const open = byServer.get(serverId) ?? new Set<string>()
    open.add(robbery.marker_name)
    byServer.set(serverId, open)
  }
  return new Set([...byServer].filter(([, open]) => types.every((type) => open.has(type))).map(([id]) => id))
}
