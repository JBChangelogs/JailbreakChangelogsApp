// Stands in for everything outside the renderer: the Electron preload bridge, the API and the sockets.
// Public data comes from snapshot.json (npm run preview:snapshot); signed-in data is the example below.
import snapshot from './snapshot.json'
import themes from './themes.json'
import type { UserProfile } from '@shared/user'
import type { MessageItem } from '@shared/messages'
import type { Item } from '@shared/item'
import type { OcrDetection, ScanResponse } from '@shared/tradeScan'
import type { TradeAd, TradeItemWire } from '@shared/trading'
import type { RobberyData, ServerRegionData } from '@shared/robbery'
import { parseCashValue } from '@renderer/lib/itemValueUtils'

const API = 'https://api.jailbreakchangelogs.com'
const INV = 'https://data.jailbreakchangelogs.com'
const OLD_INV = 'https://inventories.jailbreakchangelogs.com'
const now = Math.floor(Date.now() / 1000)

// randomUUID only exists on HTTPS pages (Electron always has it), so the preview would die on plain HTTP.
crypto.randomUUID ??= (() =>
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)
  )) as Crypto['randomUUID']
const ago = (s: number): number => now - s

// Focus moves inside the app (popovers handing focus back, inputs) would otherwise scroll the page embedding the preview.
const focus = HTMLElement.prototype.focus
HTMLElement.prototype.focus = function (options?: FocusOptions) {
  focus.call(this, { ...options, preventScroll: true })
}

// The tour's clicks are synthetic, so Chrome treats focus they cause (a popover focusing its first item)
// as keyboard focus and draws focus rings a mouse user never sees. The tour never uses the keyboard.
document.head.insertAdjacentHTML('beforeend', '<style>:focus-visible { outline: none !important; }</style>')

// Fresh state on every load, in the theme the showcase asked for.
localStorage.clear()
const params = new URLSearchParams(location.search)
const theme = params.get('theme')
if (theme && themes.some((t) => t.slug === theme)) localStorage.setItem('theme', theme)

// A website custom theme (share code + colors drawn over the site theme). The tour page holds the one in
// use and the app reads it here, so a freshly loaded app draws in it from the first frame.
interface PreviewCustomTheme {
  share_code: string
  [key: string]: unknown
}
// Answers the app's GET /v2/themes/shared/CODE, or it would drop the theme as deleted.
const customThemes = new Map<string, PreviewCustomTheme>()
try {
  const initial = (window.parent as Window & { jbclCustomTheme?: PreviewCustomTheme | null }).jbclCustomTheme
  if (initial) {
    customThemes.set(initial.share_code, initial)
    localStorage.setItem('custom_theme', JSON.stringify(initial))
  }
} catch {
  // Opened on its own or cross-origin: no custom theme.
}
if (params.get('themebg')) {
  const theme = { share_code: 'PREVBG23', label: 'Preview', scheme: 'dark', vars: {}, logo_filter: null, icon: null, pack: { background: 'https://uploads.jailbreakchangelogs.com/theme-packs/preview.webp' } }
  customThemes.set(theme.share_code, theme)
  localStorage.setItem('custom_theme', JSON.stringify(theme))
}
// The tour opens the app straight on the chapter's tab.
const activeTab = params.get('tab') ?? 'messages'
const tabs = (params.get('tabs') ?? [...new Set(['messages', activeTab])].join(',')).split(',').map((type) => ({ id: `${type}-tab`, type }))
const splitPair = params.get('split')?.split(',')
if (splitPair?.length === 2) for (const type of splitPair) if (!tabs.some((t) => t.type === type)) tabs.push({ id: `${type}-tab`, type })
const split = splitPair?.length === 2 ? { left: `${splitPair[0]}-tab`, right: `${splitPair[1]}-tab`, ratio: Number(params.get('ratio') ?? 0.5) } : null
localStorage.setItem('jbcl:tabs', JSON.stringify({ tabs, activeId: split?.left ?? tabs.find((t) => t.type === activeTab)?.id ?? tabs[0].id, split }))
localStorage.setItem('jbcl:navigation-mode', params.get('nav') === 'simple' ? 'simple' : 'tabs')
if (params.get('bookmarks')) localStorage.setItem('jbcl:tab-bookmarks', JSON.stringify([{ id: 'b1', type: 'values', title: 'Values | Javelin', state: {} }, { id: 'b2', type: 'tradehistory', title: 'Trade History | Jakobiis', state: {} }, { id: 'b3', type: 'inventory', title: 'Inventory | v3kmw', state: {} }, { id: 'b4', type: 'calculator', title: 'Calculator', state: {} }]))
localStorage.setItem('jbcl:restore-tabs', 'auto')
localStorage.setItem('jbcl:tabs-notice', 'false')
localStorage.setItem('jbcl:overlay-notice', 'false')

/* ---------- Example data ---------- */

const people = snapshot.people as unknown as UserProfile[]
const [me, sencha, smyke, kas, pika, flik, trevor] = people
const routes = snapshot.routes as Record<string, unknown>
routes[`${API}/v2/themes`] = themes
const items = routes[`${API}/v2/items/partial`] as Item[]
const online = new Set([me, sencha, smyke, flik].map((p) => p.id))
for (const p of people) p.presence = { status: online.has(p.id) ? 'Online' : 'Offline', last_updated: now }
localStorage.setItem('jbcl:last-selected-conversation-id', sencha.id)
// Keep a joined robbery on screen so the tour can show it.
localStorage.setItem('jbcl:hide-joined-servers', 'false')

function sessionTrades(): unknown {
  type Row = { first_time: number; last_time: number }
  const source = routes[`${OLD_INV}/trades/user/120276120`] as { completed: Row[]; pending: Row[] }
  const completed = [...source.completed]
    .sort((a, b) => b.last_time - a.last_time)
    .map((trade, i) => (i < 6 ? { ...trade, first_time: now - 300 - i * 420, last_time: now - 300 - i * 420 } : trade))
  return { completed, pending: source.pending }
}

function ownInventory(): unknown {
  const valued = items.filter((item) => parseCashValue(item.cash_value) > 0).sort((a, b) => parseCashValue(b.cash_value) - parseCashValue(a.cash_value))
  const owned = valued.filter((_, i) => i % 7 === 3).slice(0, 45)
  return {
    data: owned.map((item, i) => ({ id: item.id, is_original_owner: i % 9 === 0 })),
    duplicates: owned.filter((_, i) => i % 5 === 1).map((item) => ({ id: item.id }))
  }
}

function fullInventory(userId: string): unknown {
  const valued = items.filter((item) => parseCashValue(item.cash_value) > 0)
  const pick = valued.filter((_, i) => (i + Number(userId.slice(-2))) % 6 === 0).slice(0, 60)
  const traders = [176754054, 1210210, 2207291, 98723145, 55512301, 33019282]
  const record = (item: Item, i: number): unknown => ({
    id: `${userId}-${item.id}-${i}`,
    item_id: item.id,
    title: item.name,
    categoryTitle: item.type,
    level: null,
    season: null,
    timesTraded: item.metadata?.TimesTraded ?? (i * 37) % 900,
    uniqueCirculation: item.metadata?.UniqueCirculation ?? 500,
    history: [
      ...traders.slice(0, (i % 5) + 1).map((id, n) => ({ UserId: id, TradeTime: ago(86400 * (i + 40 - n * 6)) })),
      { UserId: Number(userId), TradeTime: ago(86400 * i) }
    ],
    info: [
      { title: 'Original Owner', value: i % 5 === 0 ? userId : '176754054' },
      { title: 'Created At', value: new Date((now - 86400 * (400 + i * 9)) * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) },
      { title: 'Cash Value', value: item.cash_value },
      { title: 'Duped Value', value: item.duped_value }
    ],
    isOriginalOwner: i % 5 === 0,
    ...(i === 4 ? { Sign: ['Badimo'] } : {})
  })
  const data = pick.filter((_, i) => i % 7 !== 2).map(record)
  const copies = pick.slice(0, 3).map((item, i) => record(item, 100 + i))
  const duplicates = pick.filter((_, i) => i % 7 === 2).map(record)
  return {
    user_id: userId,
    trade_note: { note: 'LF hypers and torpedo, NFT the Javelin' },
    data: [...data, ...copies],
    duplicates,
    item_count: data.length + copies.length,
    dupe_count: duplicates.length,
    level: 47,
    money: 18_450_000,
    xp: 92_000,
    gamepasses: ['VIP', 'PremiumGarage', 'TradingVIP', 'Stereo'],
    scan_count: 38,
    bot_id: '4410020044',
    created_at: ago(86400 * 210),
    updated_at: ago(5400)
  }
}

function networthHistory(userId: string): unknown[] {
  const inv = fullInventory(userId) as { data: { categoryTitle: string; info: { title: string; value: string }[] }[]; duplicates: unknown[]; money: number }
  const byCat: Record<string, number> = {}
  let total = 0
  for (const item of inv.data) {
    const value = Math.max(0, parseCashValue(item.info[2].value))
    byCat[item.categoryTitle] = (byCat[item.categoryTitle] ?? 0) + value
    total += value
  }
  const percentages = Object.fromEntries(Object.entries(byCat).map(([k, v]) => [k, (v / total) * 100]))
  return Array.from({ length: 24 }, (_, i) => {
    const scale = 1 - i * 0.025 + (i % 3) * 0.01
    return {
      snapshot_time: ago(86400 * 5 * i + 5400),
      networth: Math.round((total + 42_000_000 + inv.money) * scale),
      inventory_value: Math.round(total * scale),
      inventory_count: inv.data.length - Math.floor(i / 3),
      money: Math.round(inv.money * scale),
      duplicates_count: inv.duplicates.length,
      duplicates_value: Math.round(42_000_000 * scale),
      percentages
    }
  })
}

const lfgUser = (p: UserProfile, robloxName: string): unknown => ({
  id: p.id,
  username: p.username,
  global_name: p.global_name,
  avatar_url: p.avatar ? `https://cdn.discordapp.com/avatars/${p.id}/${p.avatar}.png` : null,
  roblox_display_name: robloxName
})
const lfgRatings = { visible: true, raters: 6, tags: [{ value: 'friendly', label: 'Friendly', positive: true, count: 5 }, { value: 'good_comms', label: 'Good comms', positive: true, count: 3 }] }
const lfgPosts = (): unknown[] => [
  { id: 41, activity: 'robberies', title: 'Grinding robberies all night, need 2 more', description: 'Doing every store and the big three on rotation. Need people who can hold the getaway car. VC preferred but not required.', tags: ['cash_grinding', 'voice_chat', 'north_america'], max_members: 4, member_count: 2, members: [lfgUser(sencha, 'SenchaTF'), lfgUser(kas, 'kasjb')], created_at: ago(1500), expires_at: now + 19800, status: 'open', user: lfgUser(sencha, 'SenchaTF'), ratings: lfgRatings },
  { id: 40, activity: 'bounty_hunting', title: 'Bounty squad, taking down top criminals', description: '', tags: ['roblox_chat', 'europe'], max_members: 3, member_count: 1, created_at: ago(3600), expires_at: now + 18000, status: 'open', user: lfgUser(smyke, 'smykejb'), ratings: { visible: false, raters: 0, tags: [] } },
  { id: 39, activity: 'hyperchrome_grinding', title: 'HyperShift grind, level 5 pity', description: 'Splitting robberies to max out pity for everyone.', tags: ['contract_grinding', 'voice_chat'], max_members: 5, member_count: 5, created_at: ago(7200), expires_at: now + 14400, status: 'full', user: lfgUser(pika, 'pikapals'), ratings: lfgRatings },
  { id: 38, activity: 'own_server', title: 'Chill private server, airdrops and chat', description: 'My server, all welcome. No exploiting.', tags: ['airdrops', 'roblox_chat', 'oceania'], max_members: 8, member_count: 3, created_at: ago(9000), expires_at: now + 12600, status: 'open', user: lfgUser(me, 'JBCLDev'), ratings: lfgRatings, group_id: 'g-lfg-38' }
]

let nextId = 1000
function msg(from: UserProfile, to: UserProfile, secondsAgo: number, content: string, extra: Partial<MessageItem> = {}): MessageItem {
  return { id: String(nextId++), parent_id: null, sender_id: from.id, receiver_id: to.id, content, metadata: null, created_at: ago(secondsAgo), read_at: ago(secondsAgo), ...extra }
}

// Some names are shared (the Arachnid is also a rim), so prefer the vehicle.
const byName = (name: string): Item =>
  (items.find((i) => i.name === name && i.type === 'Vehicle') ?? items.find((i) => i.name === name)) as Item
const millions = (...names: string[]): string => `${Math.round(names.reduce((t, n) => t + parseCashValue(byName(n).cash_value), 0) / 1e6)}m`

const TRADE_ID = 4821
const OFFER_ID = 9312
const asked = msg(sencha, me, 960, 'I have a Torpedo and a Beam Hybrid. would that work?')
const threads = new Map<string, MessageItem[]>([
  [sencha.id, [
    msg(sencha, me, 1080, 'hey, saw your trade ad for the Javelin. still available?'),
    msg(me, sencha, 1020, 'yep! looking for a couple vehicles or a hyperchrome'),
    asked,
    msg(me, sencha, 900, 'checking values real quick'),
    msg(me, sencha, 720, `that's ${millions('Torpedo', 'Beam Hybrid')} for my ${millions('Javelin')}, works for me`, { parent_id: asked.id }),
    msg(sencha, me, 540, 'deal, sending the offer now'),
    msg(sencha, me, 420, '', { metadata: { type: 'offer_accepted', trade: TRADE_ID, offer: OFFER_ID } })
  ]],
  [smyke.id, [msg(smyke, me, 1800, 'you still need a Brulee?', { read_at: null }), msg(smyke, me, 1750, 'can do it for a Torpedo', { read_at: null })]],
  [kas.id, [msg(me, kas, 7200, 'ty for the help earlier')]],
  [pika.id, [msg(pika, me, 86400, 'gg')]],
  [flik.id, [msg(flik, me, 2 * 86400, 'lmk if you want the HyperRed')]],
  [trevor.id, [msg(trevor, me, 3 * 86400, 'are you selling the Arachnid?', { read_at: null })]]
])

// A group chat alongside the DMs. Newer than the open DM, so it sits at the top of the list.
const GROUP_ID = '7300000000000000001'
const GROUP_NAME = 'Trade crew' // preview/tour.ts finds the group by this name
const group = {
  id: GROUP_ID,
  name: GROUP_NAME,
  owner_id: me.id,
  created_at: ago(5 * 3600),
  member_ids: [me, sencha, smyke, flik, kas].map((p) => p.id)
}
let groupUnread = 2
const groupMsg = (from: UserProfile, secondsAgo: number, content: string, metadata: Record<string, unknown> | null = null): MessageItem =>
  ({ ...msg(from, me, secondsAgo, content, { metadata }), receiver_id: GROUP_ID, group_id: GROUP_ID } as MessageItem)
const groupThread: MessageItem[] = [
  groupMsg(me, 5 * 3600, '', { type: 'members_added', user_ids: [sencha.id, smyke.id, flik.id, kas.id] }),
  groupMsg(smyke, 4 * 3600, 'who has a spare Torpedo?'),
  groupMsg(flik, 3.9 * 3600, 'me, but it costs you a HyperRed'),
  groupMsg(sencha, 330, 'just got a Javelin, gg everyone'),
  groupMsg(kas, 300, 'nice, gg')
]
const groupSummary = (): unknown => ({ ...group, unread_count: groupUnread, message: groupThread[groupThread.length - 1] })

function wire(name: string): TradeItemWire {
  const it = byName(name)
  return { id: String(it.id), name: it.name, type: it.type, info: { cash_value: it.cash_value, duped_value: it.duped_value, trend: it.trend, demand: it.demand } }
}
function ad(id: number, author: UserProfile, hoursAgo: number, offering: string[], requesting: string[], note: string | null = null): TradeAd {
  return {
    id, author: author.id, note, created_at: ago(hoursAgo * 3600), expires: ago(hoursAgo * 3600) + 24 * 3600,
    offering: offering.map(wire), requesting: requesting.map(wire),
    user: author as TradeAd['user']
  }
}
const ads = [
  ad(TRADE_ID + 3, flik, 2, ['Javelin'], ['HyperRed Level 5', 'Beam Hybrid'], 'Looking for HyperRed + adds. Can add a little for the right offer.'),
  ad(TRADE_ID + 2, trevor, 5, ['Torpedo', 'Arachnid'], ['Javelin']),
  ad(TRADE_ID + 1, smyke, 20, ['Molten M12', 'Brulee'], ['Torpedo'], 'Quick trade, online now'),
  ad(TRADE_ID, me, 23, ['Javelin'], ['Torpedo', 'Beam Hybrid'])
]
const acceptedOffer = { id: OFFER_ID, trade: TRADE_ID, offering: ['Torpedo', 'Beam Hybrid'].map(wire), requesting: ['Javelin'].map(wire), status: 1, created_at: ago(500) }

const region = (city: string, regionName: string, country: string, countryCode: string): ServerRegionData =>
  ({ status: 'success', city, regionName, country, countryCode, region: '', zip: '', lat: 0, lon: 0, timezone: '', isp: '', org: '', as: '', query: '' })
function robbery(marker_name: string, name: string, status: number, minutesAgo: number, crims: number, cops: number, place: ServerRegionData, metadata: RobberyData['metadata'] = null): RobberyData {
  const job_id = crypto.randomUUID()
  const players = [...Array(crims + cops)].map((_, i) => ({ user_id: String(i), username: null, team: i < crims ? 'Criminal' : 'Police', level: 1, has_season_pass: false, money: 0, xp: 0, gamepasses: [] }))
  regions[job_id] = place
  return { marker_name, name, status, progress: null, metadata, job_id, server_time: 19.7, timestamp: ago(minutesAgo * 60), server: { job_id, server_time: 19.7, timestamp: ago(minutesAgo * 60), bot_id: 1, players } }
}
const regions: Record<string, ServerRegionData> = {}
const robberies = [
  robbery('Casino', 'Crown Jewel', 2, 0.2, 6, 3, region('Ashburn', 'Virginia', 'United States', 'US'), { casino_code: '4817', casino_time: now + 154 }),
  robbery('Bank', 'Rising City Bank', 1, 0.6, 9, 4, region('Frankfurt', 'Hesse', 'Germany', 'DE'), { floor: '2CorporateOffices' }),
  robbery('Bank', 'Rising City Bank', 1, 1.4, 5, 3, region('London', 'England', 'United Kingdom', 'GB')),
  robbery('CargoPlane', 'Cargo Plane', 1, 1, 4, 2, region('Dallas', 'Texas', 'United States', 'US'), { plane_time: now + 131, map_kind: 'cargo_plane', map_born: now - 40 }),
  robbery('TrainCargo', 'Cargo Train', 1, 1.2, 6, 2, region('Chicago', 'Illinois', 'United States', 'US'), { map_kind: 'cargo_train', map_born: now - 70 }),
  robbery('TrainPassenger', 'Passenger Train', 1, 2.5, 4, 4, region('Paris', 'Ile-de-France', 'France', 'FR'), { map_kind: 'passenger_train', map_born: now - 120 }),
  robbery('CargoShip', 'Cargo Ship', 1, 3.5, 3, 2, region('Tokyo', 'Tokyo', 'Japan', 'JP'), { map_kind: 'cargo_ship', map_born: now - 150 }),
  robbery('Tomb', 'Tomb', 1, 1.8, 2, 1, region('Toronto', 'Ontario', 'Canada', 'CA'), { gems_left: 4, gems_total: 6 }),
  robbery('Museum', 'Museum', 1, 2, 7, 5, region('Amsterdam', 'North Holland', 'Netherlands', 'NL')),
  robbery('Mansion', 'Mansion', 2, 3, 11, 6, region('Los Angeles', 'California', 'United States', 'US')),
  robbery('PowerPlant', 'Power Plant', 1, 4, 3, 1, region('Singapore', 'Central', 'Singapore', 'SG')),
  robbery('MoneyTruck', 'Bank Truck', 1, 5, 5, 2, region('Warsaw', 'Mazovia', 'Poland', 'PL')),
  robbery('MoneyTruck', 'Bank Truck', 2, 0.4, 4, 3, region('Madrid', 'Madrid', 'Spain', 'ES'), { truck_x: -260, truck_z: 1630 }),
  robbery('Jewelry', 'Jewelry Store', 1, 6, 8, 4, region('Sydney', 'New South Wales', 'Australia', 'AU'))
]

/* ---------- Routes ---------- */

type Handler = (url: URL, body: unknown, match: RegExpMatchArray) => unknown
const PASS = Symbol('pass')
const onInv = (handle: Handler): Handler => (u, body, m) => (u.origin === INV ? handle(u, body, m) : PASS)
let inviteCode = 'K7MPX4QD'
const conversation = (id: string): MessageItem[] => threads.get(id) ?? []
const handlers: [string, RegExp, Handler][] = [
  ['GET', /^\/v2\/themes\/shared\/([A-Z0-9]+)$/i, (_url, _body, match) => customThemes.get(match[1].toUpperCase())],
  ['GET', /^\/v2\/users\/me$/, () => ({
    ...me,
    roblox: {
      roblox_id: String(me.roblox_id),
      roblox_username: me.roblox_username,
      roblox_display_name: (me as UserProfile & { roblox_display_name?: string }).roblox_display_name,
      roblox_avatar: (me as UserProfile & { roblox_avatar?: string }).roblox_avatar,
      roblox_join_date: (me as UserProfile & { roblox_join_date?: number }).roblox_join_date
    }
  })],
  ['GET', /^\/v2\/users\/me\/experiments$/, () => ({ experiments: { app_available: 'treatment' } })],
  ['GET', /^\/v2\/users\/me\/blocked-users$/, () => ({ blocked_users: [] })],
  ['GET', /^\/v2\/users\/me\/settings$/, () => ({})],
  ['GET', /^\/v2\/users\/batch$/, (u) => people.filter((p) => u.searchParams.get('ids')?.split(',').includes(p.id))],
  ['GET', /^\/v2\/users\/(\d+)$/, (u, __, m) => (u.origin === INV ? PASS : people.find((p) => p.id === m[1]))],
  ['GET', /^\/v2\/conversations$/, () => {
    const conversations = [...threads].map(([id, list]) => ({
      recipient_id: id, message: list[list.length - 1], message_count: list.length,
      unread_count: list.filter((m) => m.sender_id === id && !m.read_at).length
    })).sort((a, b) => b.message.created_at - a.message.created_at)
    return { conversations, total_conversations: conversations.length }
  }],
  ['GET', /^\/v2\/conversations\/unread-count$/, () => ({ unread: [...threads.values()].flat().filter((m) => m.sender_id !== me.id && !m.read_at).length + groupUnread })],
  ['GET', /^\/v2\/conversations\/(\d+)\/messages$/, (_, __, m) => {
    const list = conversation(m[1])
    for (const x of list) x.read_at ??= now
    return { items: [...list].reverse(), total: list.length, page: 1, total_pages: 1, size: 50 }
  }],
  ['POST', /^\/v2\/conversations\/(\d+)\/messages$/, (_, body, m) => {
    const { content, parent_id = null, metadata = null } = body as Partial<MessageItem>
    const sent: MessageItem = { id: String(nextId++), sender_id: me.id, receiver_id: m[1], content: content ?? '', parent_id, metadata, created_at: Math.floor(Date.now() / 1000), read_at: null }
    threads.set(m[1], [...conversation(m[1]), sent])
    return { success: true, message: sent }
  }],
  ['GET', /^\/v2\/group-chats$/, () => ({ groups: [groupSummary()], total_groups: 1 })],
  ['GET', /^\/v2\/group-chats\/(\d+)$/, (_, __, m) => (m[1] === GROUP_ID ? group : undefined)],
  // No generated icon in the preview: the app falls back to the members' avatars.
  ['GET', /^\/v2\/group-chats\/(\d+)\/icon$/, () => undefined],
  ['GET', /^\/v2\/group-chats\/(\d+)\/messages$/, (_, __, m) => {
    if (m[1] !== GROUP_ID) return undefined
    groupUnread = 0
    return { items: [...groupThread].reverse(), total: groupThread.length, page: 1, total_pages: 1, size: 50 }
  }],
  ['POST', /^\/v2\/group-chats\/(\d+)\/messages$/, (_, body, m) => {
    if (m[1] !== GROUP_ID) return undefined
    const { content, parent_id = null, metadata = null } = body as Partial<MessageItem>
    const sent = { ...groupMsg(me, 0, content ?? '', metadata), parent_id }
    groupThread.push(sent)
    return { success: true, message: sent }
  }],
  ['POST', /^\/v2\/group-chats\/(\d+)\/invite$/, (_, __, m) => (m[1] === GROUP_ID ? { code: inviteCode, expires_in: 604800 } : undefined)],
  ['DELETE', /^\/v2\/group-chats\/(\d+)\/invite$/, () => {
    inviteCode = Math.random().toString(36).slice(2, 10).toUpperCase()
    return { success: true }
  }],
  ['GET', /^\/v2\/group-chats\/invites\/(\w+)$/, (_, __, m) => m[1] === inviteCode
    ? { id: group.id, name: group.name, owner_id: group.owner_id, member_ids: group.member_ids, member_count: group.member_ids.length, max_members: 10, is_member: true }
    : undefined],
  ['GET', /^\/v2\/notifications\/unread-count$/, () => ({ unread_count: 0 })],
  ['GET', /^\/v2\/notifications(\/history)?$/, () => ({ items: [], total: 0, page: 1, total_pages: 0, size: 5 })],
  ['GET', /^\/v2\/trades$/, (u) => {
    const mine = u.searchParams.get('user')
    const list = ads.filter((a) => !mine || a.author === mine)
    return { items: list, total: list.length, page: 1, total_pages: 1, size: 20 }
  }],
  ['GET', /^\/v2\/trades\/(\d+)$/, (_, __, m) => ads.find((a) => a.id === Number(m[1]))],
  ['GET', /^\/v2\/trades\/(\d+)\/offers$/, () => [acceptedOffer]],
  ['GET', /^\/v2\/trades\/(\d+)\/offers\/(\d+)$/, () => acceptedOffer],
  ['GET', /^\/v2\/users\/me\/join-history$/, () => ({ items: [], total: 0, page: 1, total_pages: 0, size: 50 })],
  ['POST', /^\/proxy\/users$/, (_, body) => {
    const wanted = ((body as { usernames?: string[] })?.usernames ?? []).map((name) => name.toLowerCase())
    const saved = (routes[`${INV}/proxy/users`] as { data: { name: string }[] }).data
    return { data: saved.filter((user) => wanted.includes(user.name.toLowerCase())) }
  }],
  ['GET', /^\/trades\/user\/(\d+)$/, (_, __, m) => (m[1] === String(me.roblox_id) ? sessionTrades() : undefined)],
  ['GET', /^\/trades\/user\/(\d+)\/activity$/, (_, __, m) => (m[1] === String(me.roblox_id) ? routes[`${OLD_INV}/trades/user/120276120/activity`] : undefined)],
  ['GET', /^\/user\/inventory$/, (u) => (u.searchParams.get('id') === String(me.roblox_id) ? ownInventory() : undefined)],
  ['GET', /^\/user$/, (u) => fullInventory(u.searchParams.get('id') ?? '1')],
  ['GET', /^\/v2\/users\/(\d+)$/, onInv((_, __, m) => fullInventory(m[1]))],
  ['GET', /^\/v2\/users\/(\d+)\/networth\/history$/, onInv((_, __, m) => networthHistory(m[1]))],
  ['GET', /^\/v2\/users\/(\d+)\/money\/history$/, onInv(() => Array.from({ length: 30 }, (_, i) => ({ money: 18_450_000 - i * 310_000 + (i % 4) * 120_000, updated_at: ago(86400 * 4 * i + 5400) })))],
  ['GET', /^\/v2\/users\/(\d+)\/scans$/, onInv(() => Array.from({ length: 38 }, (_, i) => ({ scan_id: `scan-${i}`, created_at: ago(86400 * 5 * i + 5400) })))],
  ['GET', /^\/queue\/position\/(\d+)$/, onInv(() => undefined)],
  ['GET', /^\/v2\/users\/(\d+)\/inventory\/history$/, onInv((_, __, m) => ({
    as_of: ago(86400 * 20),
    items: (fullInventory(m[1]) as { data: { id: string; item_id: number; title: string; categoryTitle: string; isOriginalOwner: boolean }[] }).data.slice(0, 9).map((item, i) => ({
      item_id: item.id, branch_id: `b${i}`, catalog_item_id: item.item_id, title: item.title, category_title: item.categoryTitle,
      held_since: ago(86400 * (30 + i * 7)), original_owner: i % 3 ? String(sencha.roblox_id ?? '1') : null, is_original_owner: item.isOriginalOwner, is_duplicated: i === 4,
      history: [{ from_user_id: String(kas.roblox_id ?? '2'), to_user_id: m[1], trade_time: ago(86400 * (30 + i * 7)), gap: false }]
    }))
  }))],
  ['GET', /^\/v2\/item-instances\/[^/]+\/owner$/, onInv(() => ({ duplicated_since: false, owners: [{ user_id: String(flik.roblox_id ?? '3'), last_seen: ago(7200), still_held: true, left_at: null }] }))],
  ['GET', /^\/v2\/me\/scan$/, onInv(() => undefined)],
  ['POST', /^\/v2\/me\/scan$/, onInv(() => ({ scan: { user_id: String(me.roblox_id) } }))],
  ['GET', /^\/v2\/users\/by-roblox-id\/(\d+)$/, (u, __, m) => (u.origin === API && m[1] === String(me.roblox_id) ? { id: me.id, username: me.username, global_name: me.global_name } : undefined)],
  ['POST', /^\/v2\/comments\/images$/, () => ({ url: 'https://uploads.jailbreakchangelogs.com/comment-images/preview.png' })],
  ['GET', /^\/v2\/comments\/sorts$/, () => [{ group: 'Date', sorts: [{ value: 'newest', label: 'Newest First' }, { value: 'oldest', label: 'Oldest First' }] }, { group: 'Activity', sorts: [{ value: 'activity', label: 'Recent Activity' }, { value: 'reactions', label: 'Most Reactions' }] }]],
  ['GET', /^\/v2\/comments$/, (u) => ({ page: 1, total: 3, total_pages: 1, size: 20, items: [
    { id: 901, content: 'Clean inventory, that Torpedo is insane', date: ago(5400), item_id: Number(u.searchParams.get('item_id')), item_type: u.searchParams.get('item_type'), edited_at: null, parent_id: null, reply_to_id: null, user: { ...sencha, roblox_display_name: 'Banana', premiumtype: 3, usernumber: 12 }, reactions: { '🔥': [kas, me, flik, trevor, pika], '😂': [flik], '👍': [kas], '❤️': [trevor], '😮': [pika], '🎉': [smyke], '💯': [kas] }, replies: [
      { id: 903, content: 'thanks!', date: ago(3600), item_id: Number(u.searchParams.get('item_id')), item_type: u.searchParams.get('item_type'), edited_at: null, parent_id: 901, reply_to_id: 901, user: { ...me, premiumtype: 2 }, reactions: {} },
      { id: 904, content: 'how much did you pay for it', date: ago(1800), item_id: Number(u.searchParams.get('item_id')), item_type: u.searchParams.get('item_type'), edited_at: ago(1700), parent_id: 901, reply_to_id: 903, user: { ...flik }, reactions: {} }] },
    { id: 902, content: 'Down to trade for the Beam Hybrid?', date: ago(86400), item_id: Number(u.searchParams.get('item_id')), item_type: u.searchParams.get('item_type'), edited_at: null, parent_id: null, reply_to_id: null, user: { ...kas }, reactions: {} },
    { id: 905, content: Array.from({ length: 8 }, (_, i) => `line ${i + 1} of a long comment about this inventory`).join('\n'), date: ago(86400 * 210), item_id: Number(u.searchParams.get('item_id')), item_type: u.searchParams.get('item_type'), edited_at: null, parent_id: null, reply_to_id: null, user: { ...trevor }, reactions: {} }
  ] })],
  ['GET', /^\/v2\/lfg-posts\/activities$/, () => [{ value: 'robberies', label: 'Robberies' }, { value: 'mansion_hopping', label: 'Mansion Hopping' }, { value: 'community_server', label: 'Community Private Server' }, { value: 'own_server', label: 'Own Private Server' }, { value: 'hyperchrome_grinding', label: 'Hyperchrome Grinding' }, { value: 'bounty_hunting', label: 'Bounty Hunting' }]],
  ['GET', /^\/v2\/lfg-posts\/tags$/, () => [{ group: 'Goal', tags: [{ value: 'cash_grinding', label: 'Cash Grinding' }, { value: 'contract_grinding', label: 'Contract Grinding' }, { value: 'airdrops', label: 'Airdrops' }] }, { group: 'Chat', tags: [{ value: 'voice_chat', label: 'Voice Chat' }, { value: 'roblox_chat', label: 'Roblox Chat' }] }, { group: 'Region', tags: [{ value: 'north_america', label: 'North America' }, { value: 'europe', label: 'Europe' }, { value: 'asia', label: 'Asia' }, { value: 'oceania', label: 'Oceania' }] }]],
  ['GET', /^\/v2\/lfg-posts\/sorts$/, () => [{ group: 'Date', sorts: [{ value: 'newest', label: 'Newest First' }, { value: 'ending_soon', label: 'Ending Soon' }] }, { group: 'Group', sorts: [{ value: 'most_spots', label: 'Most Open Spots' }] }]],
  ['GET', /^\/v2\/lfg-posts$/, (u) => {
    const activity = u.searchParams.get('activity')
    const list = lfgPosts().filter((p) => !activity || activity.split(',').includes((p as { activity: string }).activity))
    return { total: list.length, items: list, page: 1, total_pages: 1, size: 24 }
  }],
  ['GET', /^\/v2\/lfg-posts\/(\d+)$/, (_, __, m) => lfgPosts().find((p) => (p as { id: number }).id === Number(m[1]))],
  ['GET', /^\/v2\/lfg-posts\/(\d+)\/requests$/, () => [{ note: 'I can drive, have the Torpedo', created_at: ago(300), user: lfgUser(flik, 'flikjb'), ratings: lfgRatings }, { note: '', created_at: ago(900), user: lfgUser(trevor, 'trevor_jb'), ratings: { visible: false, raters: 0, tags: [] } }]],
  ['GET', /^\/v2\/users\/me\/lfg-groups/, () => ({ total: 2, page: 1, total_pages: 1, items: [{ group_id: 'g-lfg-30', in_chat: true, post: { id: 30, title: 'Mansion runs before the update', activity: 'mansion_hopping' }, joined_at: ago(90000), ended_at: ago(80000), members: [lfgUser(flik, 'flikjb'), lfgUser(trevor, 'trevor_jb'), lfgUser(kas, 'kasjb')] }, { group_id: 'g-lfg-22', in_chat: false, post: null, joined_at: ago(300000), ended_at: ago(290000), members: [] }] })],
  ['GET', /^\/v2\/users\/me\/lfg-teammates$/, () => ({ tags: [{ value: 'friendly', label: 'Friendly', positive: true }, { value: 'good_comms', label: 'Good comms', positive: true }, { value: 'skilled', label: 'Skilled', positive: true }, { value: 'helpful', label: 'Helpful', positive: true }, { value: 'toxic', label: 'Toxic', positive: false }, { value: 'afk', label: 'Went AFK', positive: false }], teammates: [{ user: lfgUser(flik, 'flikjb'), tags: [], can_rate_until: now + 86400 }, { user: lfgUser(trevor, 'trevor_jb'), tags: [], can_rate_until: now + 86400 }, { user: lfgUser(kas, 'kasjb'), tags: ['friendly'], can_rate_until: now + 86400 }] })],
  ['GET', /^\/v2\/users\/me\/lfg-age-group$/, () => ({ age_group: null, can_change_at: null, options: ['13-15', '16-17', '18-20', '21+'] })],
  ['GET', /^\/v2\/users\/[^/]+\/lfg-ratings$/, () => ({ ...lfgRatings, tags: [...lfgRatings.tags, { value: 'skilled', label: 'Skilled', positive: true, count: 2 }, { value: 'helpful', label: 'Helpful', positive: true, count: 4 }, { value: 'toxic', label: 'Toxic', positive: false, count: 0 }] })],
  ['GET', /^\/v2\/users\/[^/]+\/servers$/, () => [{ id: 7 }]],
  ['GET', /^\/v2\/users\/me\/lfg-posts$/, () => params.get('lfgempty') ? [] : lfgPosts().filter((p) => (p as { id: number }).id === 38)],
  ['GET', /^\/v2\/users\/me\/lfg-requests$/, () => params.get('lfgempty') ? [] : [{ note: 'hey!', status: 'pending', created_at: ago(600), post: lfgPosts()[0], group_id: null }]],
  ['GET', /^\/servers\/regions$/, (u) => Object.fromEntries((u.searchParams.get('ids') ?? '').split(',').map((id) => [id, regions[id] ?? null]))]
]

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (url.origin !== API && url.origin !== INV) return realFetch(input, init)
  await new Promise((r) => setTimeout(r, 120))
  const method = (init?.method ?? 'GET').toUpperCase()
  for (const [m, pattern, handle] of handlers) {
    const match = m === method && url.pathname.match(pattern)
    if (!match) continue
    const data = handle(url, typeof init?.body === "string" ? JSON.parse(init.body) : null, match)
    if (data === PASS) continue
    return data === undefined ? json({ message: 'Not found' }, 404) : json(data)
  }
  const recorded = url.origin === INV ? new URL(url.pathname + url.search, OLD_INV) : url
  const snap = routes[url.href] ?? routes[url.origin + url.pathname] ?? routes[recorded.href] ?? routes[recorded.origin + recorded.pathname]
  if (snap !== undefined) return json(snap)
  console.warn('[preview] no mock for', method, url.href)
  return json({ message: 'Not available in the preview' }, 404)
}

/* ---------- Sockets ---------- */

class FakeSocket extends EventTarget {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  readyState = FakeSocket.CONNECTING
  onopen: ((e: Event) => void) | null = null
  onmessage: ((e: MessageEvent) => void) | null = null
  onclose: ((e: CloseEvent) => void) | null = null
  onerror: ((e: Event) => void) | null = null

  constructor(readonly url: string) {
    super()
    setTimeout(() => {
      if (this.readyState !== FakeSocket.CONNECTING) return
      this.readyState = FakeSocket.OPEN
      sockets.add(this)
      this.fire(new Event('open'))
      if (url.startsWith(`${INV.replace('https', 'wss')}/tracker`)) {
        this.push({ action: 'update_robberies', full: true, set: Object.fromEntries(robberies.map((r, i) => [i, r])), removed: [] })
        this.push({ action: 'join_history_sync', servers: {} })
      }
    }, 50)
  }

  private fire(e: Event): void {
    this.dispatchEvent(e)
    ;(this as unknown as Record<string, ((e: Event) => void) | null>)[`on${e.type}`]?.(e)
  }

  push(data: unknown): void {
    this.fire(new MessageEvent('message', { data: JSON.stringify(data) }))
  }

  send(): void {}

  close(code = 1000): void {
    if (this.readyState === FakeSocket.CLOSED) return
    this.readyState = FakeSocket.CLOSED
    sockets.delete(this)
    this.fire(new CloseEvent('close', { code }))
  }
}
const sockets = new Set<FakeSocket>()
window.WebSocket = FakeSocket as unknown as typeof WebSocket

const SCAN_WIDTH = 1920
const SCAN_HEIGHT = 1035
const word = (x0: number, y0: number, x1: number, y1: number, text: string): OcrDetection => ({ x0, y0, x1, y1, text, conf: 0.95 })
const cardRow = (y: number, cards: [string, string][]): OcrDetection[] =>
  cards.flatMap(([type, name], i) => {
    const x = 494 + Math.round(i * 119.3)
    return [word(x, y, x + 54, y + 20, type), word(x, y + 22, x + 12 + name.length * 9, y + 44, name)]
  })
const TOP_CARDS: [string, string][] = [
  ['VEHICLE', 'APERTURE'],
  ['VEHICLE', 'APERTURE'],
  ['VEHICLE', 'APERTURE'],
  ['VEHICLE', 'KATANA'],
  ['VEHICLE', 'CARBONARA'],
  ['TEXTURE', 'ORANGE PIXEL']
]
const scanOf = (topCards: [string, string][]): ScanResponse => ({
  ok: true,
  width: SCAN_WIDTH,
  height: SCAN_HEIGHT,
  detections: [
    word(526, 298, 654, 322, 'SINSOMNIAC'),
    ...cardRow(344, topCards),
    word(526, 586, 616, 610, 'NCKVEGA'),
    ...cardRow(632, [['VEHICLE', 'BEIGNET']]),
    word(486, 834, 1048, 876, 'UNBALANCED: YOUR SIDE IS TOO HIGH.'),
    word(1200, 840, 1250, 868, 'EXIT'),
    word(1334, 840, 1400, 868, 'READY')
  ]
})
let finishSnip: ((result: ScanResponse) => void) | null = null
let autoEnabled = false

/* ---------- Electron bridge ---------- */

const subscribers = new Map<string, Set<(value: unknown) => void>>()
const bridge: Record<string, unknown> = {
  platform: 'win32',
  'auth.getToken': async () => 'preview',
  takePendingProtocolUrls: async () => (params.get('invite') ? [`jailbreakchangelogs://invite/${params.get('invite')}`] : []),
  'window.isMaximized': async () => false,
  setUnread: () => undefined,
  'scanner.status': async () => ({ available: true, provider: 'preview' }),
  'scanner.getAuto': async () => ({ enabled: autoEnabled, pity: true }),
  'scanner.setAutoEnabled': async (enabled: boolean) => {
    autoEnabled = enabled
    return { enabled, pity: true }
  },
  'scanner.snip': () => new Promise<ScanResponse>((resolve) => (finishSnip = resolve)),
  'analytics.isEnabled': async () => false
}
// Anything not listed resolves to nothing, and on*(callback) subscribes, so new preload calls don't break the preview.
function stub(path: string): unknown {
  return new Proxy(() => {}, {
    get: (_, key) => {
      const next = path ? `${path}.${String(key)}` : String(key)
      return bridge[next] ?? stub(next)
    },
    apply: (_, __, [callback]) => {
      if (!/(^|\.)on[A-Z]\w*$/.test(path)) return Promise.resolve(undefined)
      const set = subscribers.get(path) ?? new Set()
      subscribers.set(path, set.add(callback))
      return () => set.delete(callback)
    }
  })
}
Object.assign(window, { api: stub('') })

/* ---------- Controls for the tour (preview/tour.ts) ---------- */

const realtime = (action: string, data: unknown): void => {
  for (const s of sockets) if (s.url.startsWith(`${API.replace('https', 'wss')}/realtime`)) s.push({ action, data })
}
export const preview = {
  me,
  sencha,
  smyke,
  flik,
  // Someone typing in the group chat; several at once show as "X and Y are typing".
  groupTyping: (from: UserProfile) => realtime('typing', { user_id: from.id, group_id: GROUP_ID }),
  groupReceive(from: UserProfile, content: string) {
    const m = groupMsg(from, 0, content)
    groupThread.push(m)
    realtime('group_message_received', m)
  },
  // The other side of the open conversation: a typing indicator, then a reply.
  typing: (from: UserProfile) => realtime('typing', { user_id: from.id }),
  receive(from: UserProfile, content: string, metadata: Record<string, unknown> | null = null) {
    const m = msg(from, me, 0, content, { metadata })
    threads.set(from.id, [...conversation(from.id), m])
    realtime('message_received', m)
  },
  // Switches theme in place, the way the app follows a theme change on the website.
  theme: (slug: string) => realtime('preferences_update', { key: 'theme', value: slug }),
  // Same for a custom theme (or none), synced as its share code like the website does.
  customTheme(custom: PreviewCustomTheme | null) {
    if (custom) customThemes.set(custom.share_code, custom)
    realtime(
      'preferences_update',
      custom ? { action: 'set', key: 'custom_theme', value: custom.share_code } : { action: 'delete', key: 'custom_theme' }
    )
  },
  robloxActivity: (placeId: string | null, jobId: string | null = null, joinedAt: string | null = null) =>
    subscribers.get('onRobloxActivityChanged')?.forEach((cb) => cb({ placeId, jobId, game: placeId ? 'Jailbreak' : null, joinedAt })),
  finishSnip() {
    finishSnip?.(scanOf(TOP_CARDS))
    finishSnip = null
  },
  pityScan: (detections: unknown[]) => subscribers.get('scanner.onPityScan')?.forEach((cb) => cb(detections)),
  autoScan: (count: number) =>
    subscribers.get('scanner.onAutoResult')?.forEach((cb) => cb(scanOf(TOP_CARDS.slice(0, count))))
}
Object.assign(window, { preview })
