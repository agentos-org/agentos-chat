import type { ChatImage } from './chat-attachments'

const storeName = 'images'
const recentImages = new Map<string, ChatImage>()
let database: Promise<IDBDatabase> | undefined

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('agentos-chat-images', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' })
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        database = undefined
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    database = undefined
    throw error
  })
  return database
}

async function updateStoredImages(update: (store: IDBObjectStore) => void) {
  const db = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    update(transaction.objectStore(storeName))
  })
}

export function storeChatImages(images: readonly ChatImage[]) {
  if (!images.length) return
  images.forEach(image => recentImages.set(image.id, image))
  while (recentImages.size > 8) {
    const oldest = recentImages.keys().next().value
    if (oldest) recentImages.delete(oldest)
  }
  void updateStoredImages(store => images.forEach(image => store.put(image))).catch(() => {
    // Keep recent previews available when the browser denies persistent storage.
  })
}

export function removeChatImages(ids: readonly string[]) {
  if (!ids.length) return Promise.resolve()
  ids.forEach(id => recentImages.delete(id))
  return updateStoredImages(store => ids.forEach(id => store.delete(id)))
}

export async function loadChatImageUrl(id: string): Promise<string | undefined> {
  const recent = recentImages.get(id)
  if (recent) return recent.dataUrl

  try {
    const db = await openDatabase()
    return await new Promise<string | undefined>((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(id)
      request.onsuccess = () => resolve((request.result as ChatImage | undefined)?.dataUrl)
      request.onerror = () => reject(request.error)
    })
  } catch {
    return undefined
  }
}
