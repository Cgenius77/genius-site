// Admin-only gallery operations (never imported by the public site).
import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { GalleryItem } from '../lib/gallery'

// Firestore documents are limited to 1 MiB, so images are resized and re-encoded as JPEG.
const THUMB = { max: 520, quality: 0.78 }
const FULL = { max: 1600, quality: 0.82, budget: 850_000 } // data URL length budget for galleryFull

async function encode(file: File, max: number, quality: number) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff' // transparent PNGs become white instead of black in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', quality)
}

export async function prepareImage(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('not-an-image')
  const thumb = await encode(file, THUMB.max, THUMB.quality)
  let max = FULL.max
  let quality = FULL.quality
  let image = await encode(file, max, quality)
  while (image.length > FULL.budget && max > 600) {
    max = Math.round(max * 0.8); quality = Math.max(0.6, quality - 0.05)
    image = await encode(file, max, quality)
  }
  if (image.length > FULL.budget) throw new Error('too-large')
  return { thumb, image }
}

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
