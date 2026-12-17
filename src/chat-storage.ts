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

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The conversation remains usable when local storage is unavailable.
  }
}

export function loadConversations(): Conversation[] {
  return read<Conversation[]>(prefix + 'conversations', [])
}

export function saveConversations(conversations: Conversation[]) {
  write(prefix + 'conversations', conversations)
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

export function conversationTitle(conversation: Conversation) {
  const first = conversation.messages[0]
  return conversation.title?.trim() || first?.text.trim().replace(/\s+/g, ' ') || first?.images?.[0]?.name || ''
}

export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('')
}
