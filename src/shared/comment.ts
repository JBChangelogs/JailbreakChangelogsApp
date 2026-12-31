import type { UserFlag } from './user'

export interface CommentUser {
  id: string
  username: string | null
  global_name: string | null
  avatar: string | null
  avatar_url?: string | null
  roblox_id?: string | null
  roblox_username?: string | null
  roblox_display_name?: string | null
  roblox_avatar?: string | null
  premiumtype?: number
  usernumber?: number
  flags?: UserFlag[]
}

export interface Comment {
  id: number
  content: string
  date: number | string
  item_id: number
  item_type: string
  edited_at: number | string | null
  parent_id: number | null
  reply_to_id: number | null
  user: CommentUser
  reactions: Record<string, CommentUser[]>
  replies?: Comment[]
  images?: string[]
}

export interface CommentsPage {
  items: Comment[]
  total: number
  page: number
  total_pages: number
  size: number
}

export type CommentSort = string

export interface CommentSortGroup {
  group: string
  sorts: { value: CommentSort; label: string }[]
}
