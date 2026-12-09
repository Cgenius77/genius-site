import { useEffect, useState } from 'react'
import { firebaseReady } from './firebase-config'

// Description image of each service, managed in the admin ("Services et prix").
//   serviceImages/{serviceId}     = { thumb }  small square image shown in the service row
//   serviceImagesFull/{serviceId} = { image }  large version, read only when the customer opens it
// Kept apart from services/{id} so the services list stays light.

// Public site: one shared listener for all thumbnails; Firebase is imported on demand.
let cache: Record<string, string> = {}
const subscribers = new Set<(m: Record<string, string>) => void>()
let started = false
function start() {
  if (started || !firebaseReady) return
  started = true
  void Promise.all([import('./firebase'), import('firebase/firestore')]).then(([{ db }, fs]) => {
    if (!db) return
    fs.onSnapshot(fs.collection(db, 'serviceImages'), snap => {
      cache = Object.fromEntries(snap.docs.map(d => [d.id, String(d.data().thumb ?? '')]).filter(([, v]) => v.startsWith('data:image/')))
      subscribers.forEach(fn => fn(cache))
    }, () => { /* no images */ })
  }).catch(() => { /* offline */ })
}

export function useServiceThumbs() {
  const [thumbs, setThumbs] = useState<Record<string, string>>(cache)
  useEffect(() => {
    subscribers.add(setThumbs)
    start()
    setThumbs(cache)
    return () => { subscribers.delete(setThumbs) }
  }, [])
  return thumbs
}

// Boostage Facebook / TikTok are not in the services collection (they have their own price grid):
// their image uses these fixed ids in serviceImages.
export const boostImageIds = { facebook: 'boost-facebook', tiktok: 'boost-tiktok' } as const
export const boostImageNames: Record<string, string> = { 'boost-facebook': 'Boostage Facebook', 'boost-tiktok': 'Boostage TikTok' }

// One thumbnail, without listening to all of them (home page: only the few popular services).
const single = new Map<string, Promise<string>>()
export function loadServiceThumb(id: string): Promise<string> {
  if (cache[id]) return Promise.resolve(cache[id])
  if (!single.has(id)) single.set(id, (async () => {
    const [{ db }, fs] = await Promise.all([import('./firebase'), import('firebase/firestore')])
    if (!db) return ''
    const thumb = String((await fs.getDoc(fs.doc(db, 'serviceImages', id))).data()?.thumb ?? '')
    return thumb.startsWith('data:image/') ? thumb : ''
  })().catch(() => ''))
  return single.get(id)!
}

export async function loadServiceImage(id: string): Promise<string | null> {
  const [{ db }, fs] = await Promise.all([import('./firebase'), import('firebase/firestore')])
  if (!db) return null
  try {
    const snap = await fs.getDoc(fs.doc(db, 'serviceImagesFull', id))
    const image = snap.data()?.image
    return typeof image === 'string' ? image : null
  } catch { return null }
}

// ---------- Admin ----------
// Square thumbnail (centre crop) for the row, and the whole image for the large view.
async function squareThumb(file: File, size = 240, quality = 0.8) {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  const webp = canvas.toDataURL('image/webp', quality)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality)
}

export async function saveServiceImage(serviceId: string, file: File) {
  if (!file.type.startsWith('image/')) throw new Error('not-an-image')
  const [{ db }, fs, { compressLarge }] = await Promise.all([import('./firebase'), import('firebase/firestore'), import('./image')])
  if (!db) throw new Error('firebase-not-configured')
  const thumb = await squareThumb(file)
  if (thumb.length >= 60000) throw new Error('too-large')
  const image = await compressLarge(file)
  const batch = fs.writeBatch(db)
  batch.set(fs.doc(db, 'serviceImages', serviceId), { thumb })
  batch.set(fs.doc(db, 'serviceImagesFull', serviceId), { image })
  await batch.commit()
}

export async function removeServiceImage(serviceId: string) {
  const [{ db }, fs] = await Promise.all([import('./firebase'), import('firebase/firestore')])
  if (!db) throw new Error('firebase-not-configured')
  const batch = fs.writeBatch(db)
  batch.delete(fs.doc(db, 'serviceImages', serviceId))
  batch.delete(fs.doc(db, 'serviceImagesFull', serviceId))
  await batch.commit()
}
