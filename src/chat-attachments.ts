import type { ModelInfo } from 'agentos-sdk-ts'
import { newId } from './chat-storage'

export interface ChatImage {
  id: string
  name: string
  mediaType: string
  dataUrl: string
}

export type ChatImagePickerIssue = 'too-large' | 'unreadable' | 'limit'

export const maxChatImages = 4
export const maxChatImageBytes = 5 * 1024 * 1024
export const chatImageAccept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.bmp'

const errors = {
  empty: 'The image file is empty.',
  'too-large': 'Each image must be 5 MB or smaller.',
  unsupported: 'Choose a PNG, JPEG, WebP, GIF, or BMP image.',
  unreadable: 'The image file could not be read.',
}

export class ChatImageError extends Error {
  readonly code: keyof typeof errors

  constructor(code: keyof typeof errors) {
    super(errors[code])
    this.name = 'ChatImageError'
    this.code = code
  }
}

export function supportsChatImages(model?: ModelInfo): boolean {
  return model?.task === 'chat' && (model.capabilities.vision || model.input.includes('image'))
}

export async function readChatImage(file: File): Promise<ChatImage> {
  if (!file.size) throw new ChatImageError('empty')
  if (file.size > maxChatImageBytes) throw new ChatImageError('too-large')

  let header: Uint8Array
  try {
    header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  } catch {
    throw new ChatImageError('unreadable')
  }
  const mediaType = imageMediaType(header)
  if (!mediaType) throw new ChatImageError('unsupported')

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const onFailure = () => reject(new ChatImageError('unreadable'))
    reader.onerror = onFailure
    reader.onabort = onFailure
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve({ id: newId(), name: file.name, mediaType, dataUrl: reader.result })
      } else {
        onFailure()
      }
    }
    try {
      reader.readAsDataURL(file.slice(0, file.size, mediaType))
    } catch {
      onFailure()
    }
  })
}

function imageMediaType(header: Uint8Array) {
  const characters = String.fromCharCode(...header)
  if (characters.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (characters.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (characters.startsWith('RIFF') && characters.slice(8) === 'WEBP') return 'image/webp'
  if (characters.startsWith('GIF87a') || characters.startsWith('GIF89a')) return 'image/gif'
  if (characters.startsWith('BM')) return 'image/bmp'
}
