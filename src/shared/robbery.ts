export interface ServerRegionData {
  status: string
  country: string
  countryCode: string
  region: string
  regionName: string
  city: string
  zip: string
  lat: number
  lon: number
  timezone: string
  isp: string
  org: string
  as: string
  query: string
}

export interface RobberyPlayer {
  user_id: string
  username: string | null
  team: string
  level: number
  has_season_pass: boolean
  money: number
  xp: number
  gamepasses: string[]
}

export type RobberyMapKind = 'cargo_ship' | 'cargo_plane' | 'cargo_train' | 'passenger_train'

export interface RobberyData {
  marker_name: string
  name: string
  status: number
  progress: number | null
  metadata: {
    casino_code?: string
    plane_time?: number
    casino_time?: number
    map_kind?: RobberyMapKind
    map_born?: number
    map_route?: number
    floor?: string
    truck_x?: number
    truck_z?: number
    gems_left?: number
    gems_total?: number
  } | null
  job_id: string
  server_time: number
  timestamp: number
  region_id?: string
  region_data?: ServerRegionData
  server?: {
    job_id: string
    server_time: number
    timestamp: number
    bot_id: number
    players: RobberyPlayer[]
  }
}
