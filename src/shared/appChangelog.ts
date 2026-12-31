export interface AppChangelogEntry {
  version: string
  date: string
  added?: string[]
  changed?: string[]
  fixed?: string[]
  removed?: string[]
}

export function formatChangelogMarkdown(entry: AppChangelogEntry): string {
  const sections: [string, string[] | undefined][] = [
    ['Added', entry.added],
    ['Changed', entry.changed],
    ['Fixed', entry.fixed],
    ['Removed', entry.removed]
  ]
  return sections
    .filter(([, items]) => items?.length)
    .map(([title, items]) => `### ${title}\n\n${(items ?? []).map((i) => `- ${i}`).join('\n')}`)
    .join('\n\n')
}

export const UPDATE_NOTES_LIMIT = 10

export function formatUpdateNotes(entries: AppChangelogEntry[]): string {
  return entries
    .slice(0, UPDATE_NOTES_LIMIT)
    .map((entry) => `## ${entry.version}\n\n${formatChangelogMarkdown(entry)}`)
    .join('\n\n')
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

export function notesSince(notes: string, currentVersion: string | undefined): string {
  const blocks = notes.split(/^## /m).slice(1)
  if (!blocks.length || !currentVersion) return notes
  const merged: Record<string, string[]> = {}
  for (const block of blocks) {
    const [version = '', ...lines] = block.split('\n')
    if (compareVersions(version.trim(), currentVersion) <= 0) continue
    let section = ''
    for (const line of lines) {
      if (line.startsWith('### ')) section = line.slice(4).trim().toLowerCase()
      else if (line.startsWith('- ') && section) (merged[section] ??= []).push(line.slice(2))
    }
  }
  return formatChangelogMarkdown({ version: '', date: '', ...merged })
}

export const APP_CHANGELOG: AppChangelogEntry[] = [
  {
    version: '0.15.0',
    date: '2026-12-31',
    added: [
      'Inventory Checker: look up any player\'s inventory, with a breakdown, multiple copies, value graphs, comments and older scans',
      'Looking for Group: find players for robberies, private servers and more, then chat and find servers together',
      'Split tabs: drag a tab to the edge of the window, or use the tab menu, to show two tabs side by side. Pages adjust to fit the narrower width',
      'Trade History shows stats for your current trading session',
      'The trade calculator suggests items from your inventory and warns when you are overpaying',
      'Comments now look and work like the website, with image uploads, a reactions list and new sort options',
      'The new tab page cycles through background images, or shows your custom theme\'s background'
    ],
    changed: [
      'Uses less CPU while tabs are hidden: timers, polling and animations pause until you come back',
      'Bookmarks on the new tab page show the page name as well as the user or item',
      'Item names on inventory, OG Finder and Dupe Finder cards use the same font as the website'
    ],
    fixed: [
      'The trade activity chart no longer lags when you hover over it'
    ]
  },
  {
    version: '0.14.2',
    date: '2026-12-28',
    changed: [
      'The robbery and bounty trackers use far less data: after the first load, only what changed is downloaded'
    ],
    fixed: [
      'Old robberies and bounties no longer stay on screen after reconnecting when there are none left'
    ]
  },
  {
    version: '0.14.1',
    date: '2026-12-26',
    fixed: [
      'The robbery tracker no longer gets stuck switching between connecting and showing no robberies when it asks you to verify.'
    ]
  },
  {
    version: '0.14.0',
    date: '2026-12-25',
    added: [
      'Robbery map: see open robberies on the Jailbreak map, with trains, ships and planes moving along their routes. Click a marker to see its servers and join. Switch back to the list from the top bar',
      'Hyperchrome presets in the robbery sidebar: pick a hyperchrome to see the robberies that drop it',
      'Combo filters for servers where Museum or Jewelry is open alongside the Power Plant',
      'Robbery cards show the bank floor and how many tomb gems are left'
    ],
    changed: [
      'Reworked the robbery sidebar: robberies are split into places and moving ones, server size is a quick switch, and sorting is a single Newest/Oldest button',
      'Trains, ships and planes that have left the map no longer show in the tracker'
    ]
  },
  {
    version: '0.13.0',
    date: '2026-12-02',
    added: [
      'Overlay hotkeys: right-click any button in the overlay dock and press a key to bind it, then press that key to open or close that window',
      'Settings in the overlay: open them from the gear in the top bar'
    ],
    changed: [
      'Dragging a stacked calculator item takes one copy at a time; scroll while dragging to carry more or fewer'
    ],
    fixed: [
      'Dragging items in the overlay calculator',
      'Dragging a calculator item off the window now removes it, instead of doing nothing or getting stuck'
    ]
  },
  {
    version: '0.12.0',
    date: '2026-12-02',
    added: [
      'Share button on the calculator: copies a link to your trade that shows a trade preview when posted in Discord'
    ],
    changed: [
      'The calculator is easier to use: click a side to search for items or pick from your inventory, drag items to the other side to move them or off to remove them, and hover an item to change its amount or condition',
      'Calculator sides now sit one under the other with smaller, square item cards, and the items grid and filter sidebar are gone'
    ]
  },
  {
    version: '0.11.0',
    date: '2026-12-01',
    added: [
      "HyperChrome pity tracking on Windows: while you play Jailbreak, the app reads the bonus roll banner and updates that color's pity for you. You get a notification, and clicking it opens the overlay on the pity tracker. It uses the scanner download, and you can turn it off with Auto-track rolls on the Pity screen",
      'Underglow for your profile, in Profile settings and on profile cards, like on the website'
    ]
  },
  {
    version: '0.10.4',
    date: '2026-11-28',
    changed: ['Inventories, dupes, trade history and the server trackers load from our new data server']
  },
  {
    version: '0.10.3',
    date: '2026-11-28',
    added: [
      'The tray menu has Visit Website and Check for Updates, and a new look',
      'A red dot on the taskbar and tray icon when you have unread messages or notifications, with the counts when you hover the tray icon'
    ],
    changed: [
      "Discord Rich Presence hides while the app is closed to the tray, and comes back when you open it",
      "What's New in Settings shows a few versions at a time, with pages"
    ],
    fixed: ['The app checks your location for Rich Presence less often']
  },
  {
    version: '0.10.2',
    date: '2026-11-26',
    changed: [
      "Close to taskbar is now Close to tray on Windows. Closing the app keeps it running in the hidden icons on your taskbar, so the overlay shortcut and alerts keep working. Click the icon to open the app, or right-click it to quit",
      'With Start minimized and Close to tray both on, the app starts in the tray when your computer starts'
    ]
  },
  {
    version: '0.10.1',
    date: '2026-11-26',
    changed: [
      'Overlay value cards show full values, like 10,000,000 instead of 10m',
      'Click an overlay value card to see its duped value, demand, duped demand and trend'
    ],
    fixed: [
      "Overlay value cards no longer cut off item names, values or demand"
    ]
  },
  {
    version: '0.10.0',
    date: '2026-11-26',
    added: [
      "An in-game overlay on Windows. Press Alt+` while you play (or your own shortcut, set in App settings) to see the value of every item in your open trade, and open values, the calculator, trade ads, messages, the dupe finder and more in windows you can move and resize without leaving Roblox",
      'Open on startup and Start minimized options in App settings',
      'A Close to taskbar option in App settings, so the close button minimizes the app instead of quitting'
    ],
    changed: [
      'Section labels use sentence case instead of all capitals',
      'The calculator, values list and trackers fit better in small windows',
      'Dupe Finder, OG Finder and Trade History each show their own icon before you search'
    ],
    fixed: [
      "Signing in from the Linux AppImage is more reliable. The app now sets itself up to receive the login link even when a system tool is missing, which stopped the browser handing the login back to the app on some desktops, like Bazzite",
      'The trade scanner reads more items correctly, including names it saw in mixed case, items that share a name with another type (like the Volt vehicle and texture), and Volt 4x4',
      'The trade scanner keeps reading your trade during the final countdown after both sides accept'
    ]
  },
  {
    version: '0.9.7',
    date: '2026-11-18',
    fixed: [
      "Looking up lots of inventories, dupes or Roblox users in a short time no longer risks being blocked, since lookups now count as signed in"
    ]
  },
  {
    version: '0.9.6',
    date: '2026-11-17',
    added: [
      'Move between all the images in a message from the image viewer, with the arrows, the arrow keys or the thumbnails along the bottom',
      'Group chats in your conversation list show a green dot when someone in the group is online'
    ],
    changed: [
      'The image viewer fills the window, with copy, save, open original and close in the top-right corner instead of over the image',
      'Messages are easier to read, with softer highlights on messages that mention you and lighter message text',
      'Buttons on profile cards with a custom color match the card',
      'Avatars on profile cards with a background image have a border',
      'The Friends sheet loads faster'
    ],
    fixed: [
      'Your own messages show your display name instead of your username',
      'The Friends sheet and user search show the avatar each person has chosen, instead of an old custom avatar or their Discord avatar',
      'Online status for group chat members stays up to date, including after you come back to Messages'
    ],
    removed: [
      'The Use Twemoji setting. Emoji always use Twemoji now'
    ]
  },
  {
    version: '0.9.5',
    date: '2026-11-16',
    fixed: [
      "On Arch Linux and other installs that update through a package manager, the app never said when a new version was out. It now shows a banner with a link to the latest release"
    ]
  },
  {
    version: '0.9.4',
    date: '2026-11-15',
    added: [
      'Bookmark a tab by right-clicking it and choosing Bookmark tab. Bookmarks show on the New Tab page and open the tab as you left it, with up-to-date values',
      'The tools on the New Tab page are ordered by how often you use them'
    ],
    changed: [
      'The New Tab page fits better in small windows, with its content centred and the tools in even rows'
    ]
  },
  {
    version: '0.9.3',
    date: '2026-11-15',
    added: [
      'Links to jailbreakchangelogs.com are clickable in messages, comments, profile bios and trade notes. Links to app.jailbreakchangelogs.com open inside the app',
      'Messages with a jailbreakchangelogs.com link show a preview of the page, with its image and buttons like on Discord',
      'Click an image in a link preview to view it full size',
      'Hold Shift when clicking Delete to delete a message without confirming'
    ],
    changed: [
      'The delete message dialog shows a preview of the message you are deleting',
      'Links in the message box are coloured as you type'
    ],
    fixed: [
      "Conversations didn't stay scrolled to the bottom when link previews loaded"
    ],
    removed: [
      'Profile bios no longer make links to other websites clickable'
    ]
  },
  {
    version: '0.9.2',
    date: '2026-11-13',
    added: [
      'Send images in DMs and group chats: up to 4 at a time from the + menu, by pasting, or by dragging them in',
      'Click an image to view it full size, then copy it, save it to Downloads or open the original',
      'Right-click a message with an image to copy the image'
    ],
    changed: [
      'Images you are about to send show in the message box, and you can click them to preview before sending',
      'Images are kept for 30 days, and older ones show as expired'
    ],
    fixed: [
      "Links that open in your browser, like Roblox profile links, didn't open"
    ]
  },
  {
    version: '0.9.1',
    date: '2026-11-13',
    added: [
      'A new emoji picker in messages: search, categories, skin tones, frequently used emoji and shortcodes, with every emoji available',
      'Start typing anywhere in a conversation to jump straight into the message box'
    ],
    changed: [
      'Reactions use the new emoji picker, from both the message toolbar and the right-click menu',
      'Message drafts are saved for each conversation and stay when you switch tabs, chats or restart the app'
    ],
    fixed: [
      'Some emoji, like ❤️‍🔥 and 😶‍🌫️, showed as broken images'
    ]
  },
  {
    version: '0.9.0',
    date: '2026-11-13',
    added: [
      'A New Tab page: the + button opens it, with a search for items, users, seasons, changelogs, settings, servers and themes, and a grid of every tool',
      'The New Tab page has the Theme Marketplace, Settings and your account in the top right',
      'Hyperchrome Pity Calculator: save your level and pity for each HyperChrome color, or use Quick calc for one-off numbers',
      'OG Finder: look up someone and see who has the items they originally owned',
      'Private Servers: browse, search and join private servers, and add, edit, delete or report them',
      'Theme Marketplace in Settings: browse community themes, filter by dark, light or features, sort by newest, oldest or most used, find themes by creator, and try one on before you use it'
    ],
    changed: [
      'The app starts on the New Tab page. You can pick a different starting tab in App settings',
      'Closing your only tab opens a New Tab instead',
      'New Tab pages aren\'t restored when the app reopens, and restoring your tabs replaces the New Tab you started on',
      'User search shows display names with the username underneath'
    ],
    fixed: [
      'The trade scanner keeps working after sitting unused for a couple of minutes, instead of failing until the app restarts',
      'The message box shows Twemoji when Twemoji is turned on',
      'Dragging the window no longer shows the current tab\'s tooltip'
    ]
  },
  {
    version: '0.8.8',
    date: '2026-11-05',
    changed: [
      'The app uses less memory and CPU while minimized on Windows',
      'Times like "5m ago" update only when they change, so lists with many items use less CPU'
    ]
  },
  {
    version: '0.8.7',
    date: '2026-11-04',
    fixed: ['The trade scanner download no longer fails partway through on slower connections']
  },
  {
    version: '0.8.6',
    date: '2026-10-30',
    added: [
      'App settings: choose the tab the app opens on, the tab Ctrl+T opens, and whether to restore your tabs always, never or ask each time',
      'A Configure button on the restore tabs prompt opens these settings',
      'Group invite links: group owners can copy an invite link from Invite to Group, and reset it so the old link stops working',
      'Opening a group invite link shows the group with a Join button, and opens the group once you join',
      'Chats show when someone joins a group with an invite link',
      'Keyboard shortcuts for tabs: Ctrl+T opens a new tab, Ctrl+W closes the current tab and Ctrl+Shift+T reopens the last closed one (Cmd on macOS)',
      'Reopen closed tab in the tab right-click menu',
      '@mention and emoji suggestions while editing a message'
    ],
    changed: [
      'The app uses the Geist font, matching the website',
      'The Navigation setting moved from Display to the new App settings',
      'Tab titles show the page followed by the item or user, like "Values | HyperShift"',
      'Emoji suggestions tolerate typos and put the closest matches first',
      'The tab bar scrolls sideways when there are more tabs than fit',
      'Tabs can be dragged all the way to the end of the tab bar, which scrolls as you drag near its edges, and the + button hides while you drag'
    ],
    fixed: [
      'Opening lots of tabs no longer breaks the tab bar',
      'Tabs are easier to click',
      'Tabs no longer look blank while you drag them',
      'The rounded corner of the last tab is no longer cut off',
      'The hover highlight on tabs lines up with the selected tab',
      'The Friends button no longer moves when you open settings',
      'Ctrl+P no longer opens the print window',
      'Spacing at the top of the profile card in the Trade History sidebar'
    ]
  },
  {
    version: '0.8.5',
    date: '2026-10-28',
    added: [
      'Friends: a Friends button next to the app name shows how many friends you have and opens a list of your friends and pending requests, with a badge when someone sends you one',
      'Add, accept, decline, cancel and remove friends from anyone\'s profile card, kept in sync with the website as it happens',
      'Profile cards show the person\'s custom background and card colors, like their profile on the website',
      'Notification settings for friend requests and accepted friend requests',
      'Item pages have a Trading Metrics chart alongside value history'
    ],
    changed: [
      'Item pages are redesigned: sections are in the sidebar under an item search, comments are at the bottom of the page, similar items open in a panel on the right, and the layout adapts to narrower windows',
      'Value charts match the website, with Line and Bar views, range buttons and the current value and trend shown above the chart',
      'Changes and suggestions are shown as compact cards with a Load more button instead of pages',
      'Custom themes now color demand and trend badges, filled tabs and buttons the same way as on the website',
      'Search bars sit in a header row lined up with the page header on every tab, including Messages',
      'Messages that mention you are highlighted like replies to you',
      'Clicking anywhere on an item while making a trade adds it',
      'The "Tabs are here" message is a small popover by the + button instead of a window'
    ],
    fixed: [
      'Tabs, notifications and the restore tabs prompt can no longer be opened while an update is installing',
      'Clicking the person in a direct message\'s header opens their profile card below the name instead of over the sidebar'
    ]
  },
  {
    version: '0.8.4',
    date: '2026-10-27',
    added: [
      'Linux: the app is now also available as a .deb (Debian, Ubuntu, Mint) and .rpm (Fedora, openSUSE) package that uses your system\'s own web engine, which should run smoother than the AppImage, and updates itself',
      'Arch Linux: each release includes a PKGBUILD you can install with makepkg'
    ],
    changed: ['Message notifications show who sent the message, and in group chats which group it was sent in, with mentions shown as names']
  },
  {
    version: '0.8.3',
    date: '2026-10-27',
    changed: [
      'Auto scan now follows your Roblox window by itself and keeps working behind other windows, so there is no area to set and it works on a single monitor',
      'Auto scan finds the trade window at any Roblox window size or display scaling, and only reads the trade itself',
      'Auto scan updates faster while Roblox is the focused window',
      'When you open the app, you can choose to restore the tabs you had open last time instead of them coming back automatically',
      'Tabs are evenly spaced'
    ],
    fixed: [
      "Auto scan no longer flashes items that aren't in the trade, such as names from chat or other players' signs",
      "Scanning a trade where only the other player has added items no longer puts their items on your side or splits them across both sides",
      "The trade scanner no longer says it couldn't start the first time you use it",
      'On Linux, the app no longer turns into a gray screen when opening Trades, and tabs feel smoother'
    ],
    added: [
      'Right-click a tab to close other tabs, tabs to the left or tabs to the right',
      'Crash reports and scan stats are sent with anonymous analytics so we can find and fix problems faster'
    ]
  },
  {
    version: '0.8.2',
    date: '2026-10-24',
    added: [
      'Get notified when one of your trades completes, with a shortcut to see it in Trade History',
      'Trade History adds your completed trades as they happen, and updates its totals and chart'
    ]
  },
  {
    version: '0.8.1',
    date: '2026-10-24',
    changed: [
      'Clicking a day on the Trade History chart loads that day’s trades right away',
      'The Trade History sidebar shows all-time totals for trades, pending trades and trade partners'
    ],
    fixed: [
      'New tabs animate in when they open',
      'The unread badge on the Messages tab is no longer cut off',
      'The new tab menu no longer slides along when you open a tab or drag one'
    ]
  },
  {
    version: '0.8.0',
    date: '2026-10-24',
    added: [
      'Tabs in the title bar: open messages, trades, trackers, values, calculators and dupe finders side by side',
      'Open as many values, calculator and dupe finder tabs as you need',
      'Drag tabs to reorder them',
      'Trade History: look up anyone’s trades, with a chart of how many they made each day',
      'Your tabs, and what you had open in them, are saved between sessions',
      'Prefer the sidebar icons? Switch to Simple navigation in Display settings',
      "The What's new window now shows every change since the version you were on"
    ],
    changed: [
      'Uninstall moved to the About section in Settings',
      'Tooltips across the app now match the rest of the app',
      'The emoji picker shows the name of the emoji you hover',
      'Switching pages is faster'
    ],
    fixed: [
      'Choosing an option near the bottom of Settings no longer shifts the page out of place',
      'Option cards in Settings no longer show an outline after you click them and press a key'
    ]
  },
  {
    version: '0.7.3',
    date: '2026-10-24',
    changed: [
      'Gifts sent from Settings no longer start a message with the person you gift',
      'Hiding a conversation no longer shows an undo message'
    ]
  },
  {
    version: '0.7.2',
    date: '2026-10-24',
    added: ['Click the name above a reply to open their profile'],
    changed: [
      'Messages show display names instead of usernames',
      'Mention suggestions show the username next to the display name'
    ],
    fixed: [
      'The typing indicator no longer covers the newest message',
      'People who came online while you were away now show as online when you reconnect',
      'Messages reconnect right away after your computer wakes from sleep'
    ]
  },
  {
    version: '0.7.1',
    date: '2026-10-24',
    fixed: [
      "The What's new window has tidier spacing and bulleted lists",
      'Notification descriptions have tighter spacing'
    ]
  },
  {
    version: '0.7.0',
    date: '2026-10-24',
    added: [
      'React to messages, with your most-used emoji one click away',
      'Mention people with @ in messages, with suggestions as you type',
      'Right-click a message to react, reply, copy its text and more',
      'Join history shows how many times you have joined each robbery',
      'Search and grouped sections in Privacy settings'
    ],
    changed: [
      'Game invites show the game icon, and can only be sent from Jailbreak',
      'Discord status shows the icon of the game you are playing',
      'Clearer screens when the robbery or bounty tracker is empty, connecting or offline',
      'Clearer screens in the Dupe Finder before and after searching',
      'Sidebars have consistent spacing, with search first and filters last',
      'The notification popover matches the website',
      'Message hover highlight is brighter'
    ],
    fixed: [
      'Reacting to a message no longer jumps you to the bottom of the chat',
      'Read receipts no longer reappear when you reopen a chat',
      'Selecting a filter no longer shifts the sidebar',
      'Desktop notifications on Windows show the app icon',
      'People who joined a server show their Roblox avatar again',
      'Robbery status badges are easier to read'
    ]
  },
  {
    version: '0.6.9',
    date: '2026-10-23',
    fixed: ['Buttons at the bottom of dialogs now have even spacing on every side']
  },
  {
    version: '0.6.8',
    date: '2026-10-23',
    fixed: ['Clicking Reply now puts the cursor in the message box']
  },
  {
    version: '0.6.7',
    date: '2026-10-23',
    changed: [
      'Clicking Reply on a message puts the cursor in the message box',
      'The Playing banner is now part of the account panel at the bottom of the sidebar',
      'Checkboxes have slightly smaller corners'
    ],
    fixed: ['The alerts notice in the tracker sidebar has even spacing above and below it']
  },
  {
    version: '0.6.6',
    date: '2026-10-23',
    changed: [
      'Trade scanning is about twice as fast, and the first scan no longer waits for the scanner to load',
      'Snipping a trade reads it right after you finish selecting, without a pause'
    ]
  },
  {
    version: '0.6.5',
    date: '2026-10-23',
    added: [
      "Desktop notifications for new messages show who sent them, and now also arrive while the Messages tab is open but the app isn't focused",
      'Uninstall can now also remove your settings, sign-in and other app data',
      'A Tab style setting in Display, synced with the website: Underline or Filled',
      'Accent colors and card styles for your profile cards, in Settings > Profile',
      'Email notifications can be turned on or off in Notifications',
      'Messages that reply to you are highlighted, and Escape cancels a reply',
      'Group names can be set when starting a group chat',
      'The alerts notice in the tracker sidebar can be closed, and Clear shortcuts can be collapsed'
    ],
    changed: [
      "Settings were redesigned to match the website, with Account renamed to Profile, Supporter Gifts to Supporter and What's New to About",
      'Messages are easier to read, with Discord-style text colors, spacing, replies and typing indicator',
      'Tabs, buttons, checkboxes and colors now match the website and follow custom themes',
      'The tracker status bar shows uptime as one continuous bar',
      'Robberies switch to a list when the window is narrow, and value cards keep a consistent size',
      'Scrollbars no longer take up space on Windows'
    ],
    fixed: [
      'Resizing the window on the robberies page is no longer slow',
      'Tooltips close as soon as you move off the item they belong to',
      'Focus outlines no longer appear after clicking something and pressing a key other than Tab',
      'Messages no longer jump when cancelling a reply'
    ]
  },
  {
    version: '0.6.4',
    date: '2026-10-23',
    changed: ['New updates now show up as soon as they are released, instead of up to 30 minutes later']
  },
  {
    version: '0.6.3',
    date: '2026-10-23',
    changed: [
      "Group chats no longer show the member count next to the name, and the owner's edit pencil is centred with an Edit Group tooltip",
      'The Uninstall button now sits above the Back to app divider in the Settings sidebar'
    ],
    fixed: ['The Uninstall button now removes the app on Windows']
  },
  {
    version: '0.6.2',
    date: '2026-10-23',
    added: ['An Uninstall button at the bottom of the Settings sidebar removes the app from this computer, after asking to confirm'],
    changed: [
      'Installing on Windows is now one click: the installer shows a progress bar and opens the app when it finishes',
      'Updating from the previous version now closes and removes the old app straight away'
    ]
  },
  {
    version: '0.6.1',
    date: '2026-10-23',
    fixed: [
      'Updating from the previous version of the app now works. Pressing Update no longer just hides the banner',
      'The previous version of the app is now removed after updating, including older installs that were missed before'
    ]
  },
  {
    version: '0.6.0',
    date: '2026-10-22',
    added: [
      'The trade scanner is now a one-time download the first time you use it, instead of being part of every install and update'
    ],
    changed: [
      'Jailbreak Changelogs has been rebuilt on a much lighter engine: downloads and updates are a few MB instead of almost 200 MB, it opens almost instantly and uses less memory',
      'Your settings, theme, filters and sign-in carry over from the previous version',
      'The previous version is removed automatically once the new one is installed, along with about 115 MB of leftover cache files'
    ]
  },
  {
    version: '0.5.18',
    date: '2026-10-22',
    added: [
      "A new update banner shows what's in each update, with What's new and an Update button so you can install it when you're ready",
      'Updates found when the app starts now install automatically behind a progress screen'
    ],
    changed: [
      'Gets the app ready to move to the new, much smaller and faster version of Jailbreak Changelogs, which keeps your settings and sign-in',
      'The value chart, image cropper and notification text now load the first time you use them, so the app starts faster'
    ]
  },
  {
    version: '0.5.17',
    date: '2026-10-21',
    added: [
      'Group chats: start one from the new + next to Messages by picking more than one person. Groups sit in your conversation list alongside DMs',
      'Group chats have a member list on the right that shows who is online, an Invite to Group button, and a generated group icon. The owner can rename the group by clicking its name and remove members',
      'Leave or delete a group from the X on its row in your conversation list',
      'Messages now have day dividers, and group changes (people joining, leaving, being removed, or the group being renamed) show in the chat with clickable names',
      'Custom themes from the website: pick your own, or paste a theme code or share link to try it on before using it. Your custom theme stays in sync with the website',
      'Your mouse back and forward buttons now move between tabs, chats and settings pages',
      'Dupe Finder cards now have a Dupe check that compares the copy with the original, plus Compare histories and History buttons'
    ],
    changed: [
      'User profiles now open as a Discord-style card with their banner, description and badges, and always open beside what you clicked',
      'Supporter III avatars are shown as rounded squares everywhere, like on the website',
      "The Value Calculator's You give and You receive panels now use the same item cards as the website, with season and level badges, notes, and a quantity stepper",
      "Trade ads now list their items like the website, with each item's value and the Total, Cash and Duped totals for each side",
      'Dupe Finder cards now match the website and show the original owner',
      'Display settings were reorganized, and themes are now picked from a Change theme panel',
      'Switching between tabs is now instant after the first visit, and each tab keeps its filters and scroll position',
      'The Values list and the calculator scroll smoothly, even with every item loaded'
    ]
  },
  {
    version: '0.5.16',
    date: '2026-10-14',
    added: [
      "Every theme from the website is now in the app, including Halloween, OG, Future Tone and Catppuccin, and your theme stays in sync with the website",
      'A new Display section in Settings to pick your theme, turn on the theme cursor and show or hide the theme button in the title bar'
    ],
    changed: [
      'The theme button in the title bar now opens Display settings',
      'The Use Twemoji setting moved from Account to Display'
    ],
    fixed: [
      'The selected conversation name is readable on light themes',
      'The fade behind the message box matches the theme instead of always being black'
    ]
  },
  {
    version: '0.5.15',
    date: '2026-10-14',
    added: [
      'Make Offer now asks whether to send a Quick Offer (exactly what the ad asks for) or build a Custom Offer',
      "Shortcuts for the calculator's Clear button: Shift + click clears both sides, Ctrl + click clears Offering and Ctrl + right-click clears Requesting. They're listed at the bottom of the calculator sidebar"
    ],
    changed: [
      "Custom offers are made on their own page with the full item picker instead of a cramped popup, and Back returns you to wherever you started the offer",
      "Creating a trade ad and making an offer now show their title and Back button in the page header, like a trade ad's own page",
      'Pick how long a trade ad lasts from the timer button next to Post Trade Ad',
      "The calculator's offering and requesting totals stay pinned under the header while you scroll, in a more compact form",
      "Calculator item cards now show demand and trend for items that have no value or can't be traded",
      'The clean, duped or OG dropdown on calculator items now sits next to the item name',
      'Custom offers need at least one item before they can be sent'
    ],
    fixed: [
      'The Value Calculator header now lines up with the navigation bar and stays in place while you scroll',
      'Adding the first item to either side of the calculator no longer makes the page jump'
    ]
  },
  {
    version: '0.5.14',
    date: '2026-10-06',
    added: [
      "Value Calculator page (between Values and Dupe Finder): add items to each side and see both totals and whether you're giving or getting more, with Swap, Mirror and Clear",
      'Browse items in the calculator with search, sorting, type, demand and trend filters, or pick from your own inventory',
      'Scan trade: draw a box around a trade window and the calculator fills itself in. Scanning runs on your computer',
      'Auto scan: on the Jailbreak trading server, the calculator follows the open trade live and clears when you leave the trade menu',
      'A "Send usage data" setting under Settings → Privacy'
    ],
    changed: ['Trade ad totals now count duped items at their duped value'],
    fixed: [
      'Discord Rich Presence and the Roblox status bar no longer think you left the game after a few quiet seconds',
      'Fixed a crash when viewing your inventory in trade ads if it had an item without demand or trend info'
    ]
  },
  {
    version: '0.5.13',
    date: '2026-10-06',
    added: [
      'The app is now available for macOS. Mac users get a banner with a download link when a new version is out',
      'Choose how many to remove when an item is stacked (x2 or more) in a trade ad or offer',
      'Quick remove button on each item in the trade ad and offer sidebars',
      'Profile Comment and Item Updated notification preferences'
    ],
    changed: [
      'Notification preferences are now grouped (Trading, Comments and followers, Inventory and items, Other), with a switch for each group and a search box',
      'Deleting a message now asks for confirmation inside the app instead of a system popup',
      'Removed the Email Notifications and custom background settings for now'
    ],
    fixed: ['The settings page no longer shifts sideways when its scrollbar appears']
  },
  {
    version: '0.5.12',
    date: '2026-10-06',
    added: [
      'Shift + click an item to add it to Offering, or Ctrl + click to add it to Requesting, when creating a trade ad or making an offer'
    ],
    changed: [
      'Accepted trade offer messages now show the items that were traded',
      'Robbery tracker cards now stretch to fill the available width'
    ],
    fixed: [
      'Replies in messages no longer sit right up against the message above them',
      'The app icon now loads correctly in the installed app'
    ]
  },
  {
    version: '0.5.11',
    date: '2026-10-06',
    added: [
      'Robbery alerts: click the bell next to a robbery in the tracker sidebar to get notified when it opens',
      'Bounty alerts: get notified when a server\'s total bounty or a single player\'s bounty lands in a range you pick',
      'Alerts keep working while you\'re on other tabs',
      'Message the poster of a trade ad, or anyone who made an offer, straight from the trade details page',
      'Make Offer button on trade ads in the list'
    ],
    changed: [
      'Redesigned trade ad cards with the poster\'s Roblox name, when the ad was created and when it expires',
      'The trade details page now shows who posted the ad, the full item tiles, and when the ad expires',
      'Trade totals now value duped items at their duped value, with a cash/duped breakdown',
      'Clearer empty states for trade ads and offers',
      'Reworked the values filters: grouped sort menu, clearer type tiles, color-coded demand and trend chips, and a Clear all button',
      'Reworked the robbery and bounty tracker sidebars, with live counts per robbery and quick bounty range presets'
    ],
    fixed: [
      'Accepting, declining or deleting trade offers now shows an error if it fails instead of silently doing nothing',
      'Demand and trend filter chips no longer shift around when selected',
      'Page headers now line up exactly with the navigation bar',
      'The dupe finder search icon now matches the other search boxes'
    ]
  },
  {
    version: '0.5.10',
    date: '2026-10-06',
    changed: ['Requests to the Jailbreak Changelogs API are now marked as coming from the desktop app']
  },
  {
    version: '0.5.9',
    date: '2026-10-05',
    changed: [
      'Moved the app onto the new v2 Jailbreak Changelogs API',
      'The value list now loads items page by page as you scroll, with search, filters and sorting handled by the server, so it opens faster',
      'Similar items on an item\'s page now come from the server'
    ],
    fixed: [
      'Fixed the value list failing to load'
    ]
  },
  {
    version: '0.5.8',
    date: '2026-09-27',
    added: [
      'Robbery/Bounty trackers now show who else (of this app\'s users) is currently in a server, with avatars, via a live roster',
      'A "Hide Joined Servers" toggle in the Robbery/Bounty tracker filters - turn it off to keep a joined server visible with a small checkmark instead of hiding it'
    ],
    changed: [
      'Recording a "Join" click now goes through the tracker connection directly instead of a separate request, so it can\'t fall out of sync with the live server list'
    ]
  },
  {
    version: '0.5.7',
    date: '2026-09-26',
    changed: [
      'The download percentage during a Windows update now paces itself off how long the last step actually took instead of a fixed speed, so the steps between real progress updates are no longer noticeable'
    ]
  },
  {
    version: '0.5.6',
    date: '2026-09-26',
    changed: [
      'Restyled the update download/restart notice to sit flush with the title bar as a slim single-line strip, instead of a bulkier colored banner'
    ]
  },
  {
    version: '0.5.5',
    date: '2026-09-26',
    added: [
      'A "Check for Updates" button in Settings > What\'s New, next to your current version'
    ],
    changed: [
      'The download percentage during a Windows update now ticks up smoothly instead of jumping in steps'
    ]
  },
  {
    version: '0.5.3',
    date: '2026-09-26',
    changed: [
      'Switched the Windows installer/updater to a new engine (Velopack, replacing Squirrel.Windows) - if this particular update doesn\'t apply automatically, redownload and run the installer once from the site and auto-updates will work normally again from then on',
      'Windows updates now show real download progress (e.g. "62%") while downloading instead of just an indeterminate spinner'
    ]
  },
  {
    version: '0.5.2',
    date: '2026-09-21',
    fixed: [
      'Fixed the new Roblox status sometimes briefly claiming you were playing Jailbreak right when the app opened, even with Roblox fully closed',
      'Fixed badges (supporter, early adopter, server tag) in a user\'s profile popover getting cropped or overlapping instead of wrapping to a second line'
    ]
  },
  {
    version: '0.5.1',
    date: '2026-09-21',
    added: [
      'A "Playing X" status now shows above your account panel whenever you\'re actually in a Roblox game, with the Jailbreak logo when that\'s what you\'re playing'
    ],
    fixed: [
      'Fixed Roblox activity getting stuck showing the game you were in after you\'d already left it, if Roblox itself stayed open in the background'
    ]
  },
  {
    version: '0.5.0',
    date: '2026-09-21',
    added: [
      'Notification preferences in Settings - choose which events (trade offers, followers, comment replies, and more) actually notify you, plus a separate email notifications toggle',
      'Trade ad creation now happens right in the sidebar - offering, requesting, note, expiration, and the post button all live there while you pick items in the main panel',
      'A "..." menu on each item in a trade ad you\'re building - move it to the other side, change its condition, or remove it, without removing and re-adding it',
      'Real icons for the custom trade slots (Adds, Overpays, Upgrades, etc.) instead of text-only pills'
    ],
    changed: [
      'Rounded corners across the whole app reworked into a consistent, more rounded style - buttons, inputs, cards, and popovers all follow the same scale now',
      'Every popover, dropdown, and right-click menu now shares consistent rounding and background, including on individual menu items, which previously looked squared-off inside the rounded panel',
      'Blocking a user now shows an in-app confirmation dialog instead of the OS\'s native confirm popup',
      'Trade ad cards redesigned - items now show as proper thumbnails with their name and type, hover for value/demand/trend, and totals sit below a divider instead of next to each item',
      'Item cards in the trade ad item picker now show type, demand, and value at a glance instead of just a name and price',
      'The trade ad item picker only renders a page of items at a time instead of all 900+ at once, fixing slow scrolling and tab switching',
      'The color accent on game invite/gift embeds in chat is now a slim bar along the card\'s edge instead of a thick outer border'
    ],
    fixed: [
      'Fixed trade ad and offer avatars not showing at all - they were reading a field the API never sends, now using the linked Roblox avatar instead'
    ]
  },
  {
    version: '0.4.3',
    date: '2026-09-16',
    fixed: [
      'Fixed the message composer\'s text not being vertically centered in its input box'
    ]
  },
  {
    version: '0.4.2',
    date: '2026-09-13',
    fixed: [
      'Fixed a few background requests (Discord Rich Presence location/identity lookups, DevTools access checks) not identifying themselves as coming from the desktop app the same way the rest of the app does'
    ]
  },
  {
    version: '0.4.1',
    date: '2026-09-13',
    changed: [
      'Requests to the API now identify themselves as coming from the desktop app internally - no visible change, just more accurate backend analytics'
    ]
  },
  {
    version: '0.4.0',
    date: '2026-09-13',
    added: [
      'Completely redesigned Settings into a full page with dedicated Account, Privacy, Notifications, Rich Presence, Supporter Gifts, and What\'s New sections',
      'Custom avatar and banner uploads with crop/zoom, plus a live profile preview showing your current image before you switch to it',
      'A "Use Twemoji" toggle for emoji rendering, synced to your account',
      'Fine-grained Rich Presence controls - toggle the details/state text, Roblox badge, Join Server button, and Visit Website button independently, with a live preview of exactly what your Discord status will look like',
      'A Supporter Gifts section - redeem a gift for yourself, send one to another user, or buy a new one',
      'An uptime status monitor at the top of the Robbery and Bounty trackers, showing live bot health with a heartbeat history you can hover for ping/timestamp details, updated in real time the moment something goes down',
      'In-app notification toggle, separate from desktop notifications',
      'Markdown support in the notifications popover, plus a link to notification settings and safer link handling'
    ],
    changed: [
      'Settings toggles are now iOS-style switches instead of checkboxes',
      'The app remembers which tab and settings section you were on across a reload',
      'Server region lookups for the Robbery/Bounty trackers are now batched into one request instead of one request per visible card',
      'Notifications popover restyled to match the website more closely (tabs, sizing, spacing)'
    ],
    fixed: [
      'Fixed a crash when opening an item with no value suggestions or changelog history',
      'Fixed a crash on comments from a user with no username set',
      'Fixed the "mark all as read" icon rendering as a garbled shape instead of a checkmark',
      'Fixed the avatar/banner crop screen showing solid black instead of the selected image'
    ]
  },
  {
    version: '0.3.4',
    date: '2026-09-12',
    added: [
      'Discord Rich Presence now shows a controller badge and "Inside Jailbreak"/"Inside Trading" status while you\'re actually in a tracked Roblox server, with a Join Server button for Jailbreak',
      'A settings page, accessible from the gear icon next to your account'
    ],
    changed: [
      'Discord Rich Presence now automatically reconnects if Discord itself reloads or restarts, instead of staying disconnected for the rest of the session'
    ],
    fixed: [
      'Roblox activity detection no longer misses an already-in-progress server when the app starts after Roblox'
    ]
  },
  {
    version: '0.3.3',
    date: '2026-09-12',
    added: [
      'Right-click context menu on messages (Reply/Edit/Delete/Report), matching the hover "..." menu',
      'Custom avatar support for users who have one set',
      'A typing indicator in DMs, shown as an animated dot cluster on the sender\'s presence dot and a "is typing…" row above the composer'
    ],
    fixed: [
      'Fixed a scroll-position bug where the message list could clip the last message when the typing indicator or reply preview appeared',
      'Widened the Content-Security-Policy for images so custom avatars hosted on third-party image hosts actually load'
    ]
  },
  {
    version: '0.3.2',
    date: '2026-09-12',
    fixed: [
      'Fixed the app icon not showing at all on Linux (window icon and taskbar/launcher icon)',
      'Fixed the desktop notification title showing a raw app ID instead of "Jailbreak Changelogs" on Windows',
      'Ctrl+R now actually reloads the app instead of doing nothing'
    ]
  },
  {
    version: '0.3.1',
    date: '2026-09-12',
    added: ['Discord-style typing indicator support', 'Windows install spinner icon quality improvements'],
    fixed: ['Fixed visible pixelation/dithering in the install spinner icon']
  },
  {
    version: '0.3.0',
    date: '2026-09-11',
    added: [
      'Dupe Finder tab - search a Roblox user to see their duped items, compare item variants, and view full ownership history',
      'Full item detail pages with value history charts, suggestions, changelogs, dupes, hoarders, and similar items',
      'Comments on item pages, shown in the sidebar',
      'Native desktop notifications alongside in-app toasts',
      'A working Notifications tab'
    ]
  }
]
