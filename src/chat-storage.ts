import type { ChatImage } from './chat-attachments'

export type MessageImage = Pick<ChatImage, 'id' | 'name'>

export interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  reasoning?: string
  durationMs?: number
  outcome?: 'stopped' | 'failed'
  images?: MessageImage[]
}

export interface Conversation {
  id: string
  title?: string
  updatedAt: number
  messages: Message[]
}

export interface Appearance {
  language: 'system' | 'zh-CN' | 'en-US'
  theme: 'system' | 'light' | 'dark'
}

const prefix = 'agentos-chat:chat:'

function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    // The conversation remains usable when local storage is unavailable.
    return false
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing to clean up when local storage is unavailable.
  }
}

export interface PendingReply {
  reply: Message
  startedAt: number
}

type StoredPendingReply = PendingReply & { updatedAt: number }

const conversationsKey = prefix + 'conversations'
const pendingRepliesKey = prefix + 'pending-replies'

// Replies that are still streaming only exist in memory. Keeping a run record lets the next page
// load restore what was generated before an unexpected reload or shutdown. The record is written
// when a reply starts, before any content exists, so an early reload still leaves a visible
// "interrupted" reply instead of a blank turn.
export function savePendingReplies(replies: Readonly<Record<string, PendingReply>>) {
  const updatedAt = Date.now()
  const stored: Record<string, StoredPendingReply> = {}
  for (const [conversationId, { reply, startedAt }] of Object.entries(replies)) {
    stored[conversationId] = { reply: { ...reply }, startedAt, updatedAt }
  }
  if (Object.keys(stored).length) write(pendingRepliesKey, stored)
  else remove(pendingRepliesKey)
}

export function loadConversations(): Conversation[] {
  const conversations = read<Conversation[]>(conversationsKey, [])
  const pending = read<Record<string, Partial<StoredPendingReply> | undefined> | null>(pendingRepliesKey, null)
  if (!Array.isArray(conversations) || !pending || typeof pending !== 'object' || !Object.keys(pending).length) {
    return conversations
  }

  // Anything still pending at load time belongs to a page that was closed mid-reply.
  const restored = conversations.map(conversation => {
    const stored = pending[conversation.id]
    const reply = stored?.reply
    if (!reply || typeof reply.id !== 'string' || typeof reply.text !== 'string' ||
        conversation.messages.some(message => message.id === reply.id)) return conversation

    const durationMs = typeof stored.startedAt === 'number' && typeof stored.updatedAt === 'number'
      ? Math.max(0, stored.updatedAt - stored.startedAt) : undefined
    const message: Message = {
      ...reply, role: 'assistant', outcome: reply.outcome === 'stopped' ? 'stopped' : 'failed',
      ...(durationMs !== undefined ? { durationMs } : {}),
    }
    return { ...conversation, messages: [...conversation.messages, message] }
  })
  if (write(conversationsKey, restored)) remove(pendingRepliesKey)
  return restored
}

export function saveConversations(conversations: Conversation[]) {
  write(conversationsKey, conversations)
}

export function loadConnection() {
  const old = read<{ endpoint?: string; modelId?: string }>('agentos-chat:v1:preferences', {})
  return read(prefix + 'connection', { endpoint: old.endpoint ?? '', modelId: old.modelId ?? '' })
}

export function saveConnection(connection: ReturnType<typeof loadConnection>) {
  write(prefix + 'connection', connection)
}

export function loadAppearance(): Appearance {
  const legacy = read<Partial<Appearance> | null>('agentos-chat:v1:preferences', null)
  const stored = read<Partial<Appearance> | null>(prefix + 'appearance', legacy)
  return {
    language: stored?.language === 'zh-CN' || stored?.language === 'en-US' ? stored.language : 'system',
    theme: stored?.theme === 'light' || stored?.theme === 'dark' ? stored.theme : 'system',
  }
}

export function saveAppearance(appearance: Appearance) {
  write(prefix + 'appearance', appearance)
}

export function recentContext(messages: readonly Message[]) {
  const textMessages = messages.slice(-12).filter(message => message.text)
  if (!textMessages.length) return undefined
  return JSON.stringify(textMessages.map(message => ({
    speaker: message.role,
    text: message.text.slice(0, 2000),
  })))
}

// The title is derived on render. A manual rename wins, then the first message text. When the first
// message only has images, the caller's localized placeholder is used because image file names are
// often hashes or garbled characters and make poor titles.
export function conversationTitle(conversation: Conversation, imageTitle: string) {
  const first = conversation.messages[0]
  const text = first?.text.trim().replace(/\s+/g, ' ')
  return conversation.title?.trim() || text || (first?.images?.length ? imageTitle : '')
}

export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('')
}
