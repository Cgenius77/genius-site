import { useEffect, useState } from 'react'
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { db } from './firebase'

// Portfolio images for the design accordions.
// Stored in Firestore (Spark plan, no Cloud Storage needed), compressed by the admin site:
//   gallery/{id}      -> { category, caption, thumb (small JPEG data URL), order }
//   galleryFull/{id}  -> { image (large JPEG data URL) }, loaded only when opened in the lightbox.
export type GalleryItem = { id: string; category: string; caption: string; thumb: string; order: number }

// Loads a category's thumbnails only when `enabled` (i.e. when its accordion is opened).
export function useGallery(category: string, enabled: boolean) {
  const [state, setState] = useState<{ items: GalleryItem[]; loading: boolean; loaded: boolean }>({ items: [], loading: false, loaded: false })
  useEffect(() => {
    if (!enabled || state.loaded || !db) return
    let active = true
    setState(s => ({ ...s, loading: true }))
    getDocs(query(collection(db, 'gallery'), where('category', '==', category)))
      .then(snap => {
        if (!active) return
        const items = snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) })).sort((a, b) => a.order - b.order)
        setState({ items, loading: false, loaded: true })
      })
      .catch(() => { if (active) setState({ items: [], loading: false, loaded: true }) })
    return () => { active = false }
  }, [category, enabled, state.loaded])
  return state
}

const fullCache = new Map<string, string>()

export async function loadFullImage(id: string): Promise<string | null> {
  if (fullCache.has(id)) return fullCache.get(id)!
  if (!db) return null
  const snap = await getDoc(doc(db, 'galleryFull', id)).catch(() => null)
  const image = snap?.exists() ? String(snap.data().image ?? '') : ''
  if (image) fullCache.set(id, image)
  return image || null
}

// Latest work across all categories, for the home page (null while loading).
export function useRecentWork(count = 8) {
  const [items, setItems] = useState<GalleryItem[] | null>(null)
  useEffect(() => {
    if (!db) { setItems([]); return }
    let active = true
    getDocs(query(collection(db, 'gallery'), orderBy('order'), limit(count)))
      .then(snap => { if (active) setItems(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }))) })
      .catch(() => { if (active) setItems([]) })
    return () => { active = false }
  }, [count])
  return items
}
