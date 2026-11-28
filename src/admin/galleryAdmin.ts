// Admin-only gallery operations (never imported by the public site).
import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { GalleryItem } from '../lib/gallery'

import { prepareImage } from '../lib/image'
export { prepareImage }

function requireDb() { if (!db) throw new Error('firebase-not-configured'); return db }

export async function addImage(category: string, file: File, caption: string, order: number) {
  const firestore = requireDb()
  const { thumb, image } = await prepareImage(file)
  const ref = doc(collection(firestore, 'gallery'))
  const batch = writeBatch(firestore)
  batch.set(ref, { category, caption: caption.slice(0, 140), thumb, order, createdAt: serverTimestamp() })
  batch.set(doc(firestore, 'galleryFull', ref.id), { image })
  await batch.commit()
}

export async function replaceImage(id: string, file: File) {
  const firestore = requireDb()
  const { thumb, image } = await prepareImage(file)
  const batch = writeBatch(firestore)
  batch.update(doc(firestore, 'gallery', id), { thumb })
  batch.set(doc(firestore, 'galleryFull', id), { image })
  await batch.commit()
}

export const updateCaption = (id: string, caption: string) => updateDoc(doc(requireDb(), 'gallery', id), { caption: caption.slice(0, 140) })

export async function swapOrder(a: GalleryItem, b: GalleryItem) {
  const firestore = requireDb()
  const batch = writeBatch(firestore)
  batch.update(doc(firestore, 'gallery', a.id), { order: b.order })
  batch.update(doc(firestore, 'gallery', b.id), { order: a.order })
  await batch.commit()
}

export async function deleteImage(id: string) {
  const firestore = requireDb()
  const batch = writeBatch(firestore)
  batch.delete(doc(firestore, 'gallery', id))
  batch.delete(doc(firestore, 'galleryFull', id))
  await batch.commit()
}

export function useCategoryImages(category: string) {
  const [items, setItems] = useState<GalleryItem[] | null>(null)
  useEffect(() => {
    if (!db) return
    setItems(null)
    return onSnapshot(query(collection(db, 'gallery'), where('category', '==', category)),
      snap => setItems(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) })).sort((x, y) => x.order - y.order)),
      () => setItems([]))
  }, [category])
  return items
}
