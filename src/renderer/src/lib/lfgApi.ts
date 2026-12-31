import { request } from './serversApi'

export const LFG_MAX_TAGS = 5
export const LFG_TITLE_MIN = 3
export const LFG_TITLE_MAX = 100
export const LFG_DESCRIPTION_MAX = 1000
export const LFG_NOTE_MAX = 200
export const LFG_SIZES = [2, 3, 4, 5, 6, 7, 8, 9, 10]
export const OWN_SERVER = 'own_server'
const PRIVATE_SERVERS = ['community_server', OWN_SERVER]

export interface LfgOption {
  value: string
  label: string
}

export interface LfgTagGroup {
  group: string
  tags: LfgOption[]
}

export interface LfgActivityChoice extends LfgOption {
  options: LfgOption[]
}

export interface RatingTag extends LfgOption {
  positive: boolean
}

export interface LfgUser {
  id: string
  username: string
  global_name?: string
  avatar_url?: string | null
  roblox_avatar?: string | null
  roblox_display_name?: string | null
  roblox_username?: string | null
  premiumtype?: number
  presence?: { status?: string } | null
}

export interface LfgRatings {
  visible: boolean
  raters: number
  tags: (RatingTag & { count: number })[]
}

export interface OwnLfgPost {
  id: number
  activity: string
  title: string
  description: string
  tags: string[]
  max_members: number
  member_count: number
  members?: LfgUser[]
  created_at: number
  expires_at: number
  status: 'open' | 'full' | 'closed'
  group_id?: string | null
}

export interface LfgPost extends OwnLfgPost {
  user: LfgUser
  ratings?: LfgRatings
  server?: { id: number; link: string } | null
}

export interface LfgPostPage {
  total: number
  items: LfgPost[]
  page: number
  total_pages: number
  size: number
}

export interface LfgJoinRequest {
  note: string
  created_at: number
  user: LfgUser
  ratings?: LfgRatings
}

export interface OwnLfgRequest {
  note: string
  status: 'pending' | 'accepted' | 'denied'
  created_at: number
  decided_at?: number | null
  post: LfgPost
  group_id: string | null
}

export interface LfgHistoryGroup {
  group_id: string
  in_chat: boolean
  post: Pick<LfgPost, 'id' | 'title' | 'activity'> | null
  joined_at: number
  ended_at: number | null
  members: LfgUser[]
}

export interface LfgHistoryPage {
  total: number
  items: LfgHistoryGroup[]
  page: number
  total_pages: number
}

export interface LfgAgeGroup {
  age_group: string | null
  can_change_at: number | null
  options: string[]
}

export interface LfgTeammate {
  user: LfgUser
  tags: string[]
  can_rate_until: number
}

export interface LfgTeammates {
  tags: RatingTag[]
  teammates: LfgTeammate[]
}

export interface LfgPostInput {
  activity: string
  title: string
  description: string
  tags: string[]
  max_members: number
  server_id?: number
}

export interface LfgOptions {
  activities: LfgOption[]
  activityChoices: LfgActivityChoice[]
  tagGroups: LfgTagGroup[]
  sorts: LfgOption[]
  labels: Record<string, string>
}

export interface LfgFilters {
  query: string
  activity: string
  tags: string[]
  sort: string
  page: number
}

export const lfgName = (user: LfgUser): string =>
  user.roblox_display_name || user.roblox_username || user.global_name || user.username

export const tagGroupsFor = (activity: string, groups: LfgTagGroup[]): LfgTagGroup[] =>
  activity === 'robberies' || PRIVATE_SERVERS.includes(activity) ? groups : groups.filter(({ group }) => group !== 'Goal')

const SUGGESTED_TAGS = ['voice_chat', 'cash_grinding', 'airdrops', 'roblox_chat']

export function suggestedTags(groups: LfgTagGroup[], region?: string): string[] {
  const allowed = (value: string): boolean => groups.some(({ tags }) => tags.some((tag) => tag.value === value))
  const nearby = region && allowed(region) ? [region] : []
  return [...SUGGESTED_TAGS.filter(allowed).slice(0, 3 - nearby.length), ...nearby]
}

export function groupActivities(activities: LfgOption[]): LfgActivityChoice[] {
  const servers = activities.filter(({ value }) => PRIVATE_SERVERS.includes(value))
  return activities.flatMap((item) => {
    if (servers.length < 2 || !servers.includes(item)) return [{ ...item, options: [item] }]
    if (item !== servers[0]) return []
    return [{ value: servers.map(({ value }) => value).join(','), label: 'Private Server', options: servers }]
  })
}

export function topRatingTags(ratings: LfgRatings | undefined, limit = 3): LfgRatings['tags'] {
  return ratings?.visible
    ? ratings.tags
        .filter((tag) => tag.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, limit)
    : []
}

export function formatClosesIn(expiresAt: number, now = Date.now()): string {
  const minutes = Math.floor((expiresAt - now / 1000) / 60)
  if (minutes < 1) return 'in under a minute'
  const hours = Math.floor(minutes / 60)
  return `in ${[hours && `${hours}h`, minutes % 60 && `${minutes % 60}m`].filter(Boolean).join(' ')}`
}

function formatWait(seconds: number): string {
  const [size, unit] =
    seconds >= 86400 ? [86400, 'day'] : seconds >= 3600 ? [3600, 'hour'] : seconds >= 60 ? [60, 'minute'] : [1, 'second']
  const count = Math.max(1, Math.ceil(seconds / Number(size)))
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

export function lfgErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Something went wrong.'
  const wait = (error as Error & { data?: { retry_after?: unknown } }).data?.retry_after
  return typeof wait === 'number' && wait > 0 ? `${error.message} Try again in ${formatWait(wait)}.` : error.message
}

export const lfgErrorCode = (error: unknown): string | undefined => (error as { code?: string } | null)?.code
export const lfgErrorStatus = (error: unknown): number | undefined => (error as { status?: number } | null)?.status

const REGIONS: Record<string, string> = {
  north_america:
    'AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC TT US VC VG VI',
  south_america: 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE',
  europe:
    'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA',
  middle_east: 'AE BH EG IL IQ IR JO KW LB OM PS QA SA SY TR YE',
  africa:
    'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW',
  asia: 'AF AM AZ BD BN BT CN GE HK ID IN IO JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PH PK SG TH TJ TL TM TW UZ VN',
  oceania: 'AS AU CC CK CX FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS'
}

let regionPromise: Promise<string | undefined> | null = null

export function fetchRegion(): Promise<string | undefined> {
  regionPromise ??= fetch('https://data.jailbreakchangelogs.com/cdn-cgi/trace', { signal: AbortSignal.timeout(5000) })
    .then((res) => res.text())
    .then((text) => {
      const country = /^loc=([A-Z]{2})$/m.exec(text)?.[1]
      return country ? Object.keys(REGIONS).find((region) => REGIONS[region].split(' ').includes(country)) : undefined
    })
    .catch(() => undefined)
  return regionPromise
}

const post = (id: number): string => `/v2/lfg-posts/${id}`

let optionsPromise: Promise<LfgOptions> | null = null

function loadOptions(): Promise<LfgOptions> {
  return Promise.all([
    request<LfgOption[]>(null, '/v2/lfg-posts/activities'),
    request<LfgTagGroup[]>(null, '/v2/lfg-posts/tags'),
    request<{ sorts: LfgOption[] }[]>(null, '/v2/lfg-posts/sorts')
  ]).then(([activities, tagGroups, sortGroups]) => ({
    activities,
    activityChoices: groupActivities(activities),
    tagGroups,
    sorts: sortGroups.flatMap((group) => group.sorts),
    labels: Object.fromEntries(
      [...activities, ...tagGroups.flatMap((group) => group.tags)].map(({ value, label }) => [value, label])
    )
  }))
}

export const lfgApi = {
  options: (): Promise<LfgOptions> => {
    optionsPromise ??= loadOptions().catch((err) => {
      optionsPromise = null
      throw err
    })
    return optionsPromise
  },

  list: (token: string | null, filters: LfgFilters): Promise<LfgPostPage> => {
    const params = new URLSearchParams({ page: String(filters.page) })
    if (filters.query) params.set('query', filters.query)
    if (filters.activity) params.set('activity', filters.activity)
    if (filters.tags.length) params.set('tags', filters.tags.join(','))
    if (filters.sort) params.set('sort', filters.sort)
    return request(token, `/v2/lfg-posts?${params}`)
  },

  count: (activity: string): Promise<number> =>
    request<LfgPostPage>(null, `/v2/lfg-posts?page=1&activity=${encodeURIComponent(activity)}`).then(
      (page) => page.total,
      () => 0
    ),

  get: (token: string | null, id: number): Promise<LfgPost> => request(token, post(id)),
  create: (token: string, input: LfgPostInput): Promise<LfgPost> =>
    request(token, '/v2/lfg-posts', { method: 'POST', body: input }),
  update: (token: string, id: number, input: LfgPostInput): Promise<LfgPost> =>
    request(token, post(id), { method: 'PATCH', body: input }),
  bump: (token: string, id: number): Promise<LfgPost> => request(token, `${post(id)}/bump`, { method: 'PUT' }),
  close: (token: string, id: number): Promise<LfgPost> => request(token, `${post(id)}/closure`, { method: 'PUT' }),
  report: (token: string, id: number, reason: string): Promise<void> =>
    request(token, `${post(id)}/reports`, { method: 'POST', body: { reason } }),

  join: (token: string, id: number, note: string): Promise<void> =>
    request(token, `${post(id)}/requests`, { method: 'POST', body: { note } }),
  cancel: (token: string, id: number): Promise<void> => request(token, `${post(id)}/requests/me`, { method: 'DELETE' }),
  requests: (token: string, id: number): Promise<LfgJoinRequest[]> => request(token, `${post(id)}/requests`),
  decide: (token: string, id: number, userId: string, decision: 'accept' | 'deny'): Promise<unknown> =>
    request(token, `${post(id)}/requests/${encodeURIComponent(userId)}/decision`, { method: 'PUT', body: { decision } }),

  myPosts: (token: string): Promise<OwnLfgPost[]> => request(token, '/v2/users/me/lfg-posts'),
  myRequests: (token: string): Promise<OwnLfgRequest[]> => request(token, '/v2/users/me/lfg-requests'),
  history: (token: string, page: number): Promise<LfgHistoryPage> => request(token, `/v2/users/me/lfg-groups?page=${page}`),

  servers: async (token: string, userId: string): Promise<{ id: number }[]> => {
    try {
      const servers = await request<{ id: number }[]>(token, `/v2/users/${encodeURIComponent(userId)}/servers`)
      return Array.isArray(servers) ? servers : []
    } catch (err) {
      if (lfgErrorStatus(err) === 404) return []
      throw err
    }
  },

  ageGroup: (token: string): Promise<LfgAgeGroup> => request(token, '/v2/users/me/lfg-age-group'),
  setAgeGroup: (token: string, ageGroup: string): Promise<LfgAgeGroup> =>
    request(token, '/v2/users/me/lfg-age-group', { method: 'PUT', body: { age_group: ageGroup } }),
  clearAgeGroup: (token: string): Promise<LfgAgeGroup> => request(token, '/v2/users/me/lfg-age-group', { method: 'DELETE' }),

  ratings: (token: string | null, userId: string): Promise<LfgRatings> =>
    request(token, `/v2/users/${encodeURIComponent(userId)}/lfg-ratings`),
  teammates: (token: string): Promise<LfgTeammates> => request(token, '/v2/users/me/lfg-teammates'),
  rate: (token: string, userId: string, tags: string[]): Promise<void> =>
    request(token, `/v2/users/${encodeURIComponent(userId)}/lfg-ratings/me`, { method: 'PUT', body: { tags } })
}
