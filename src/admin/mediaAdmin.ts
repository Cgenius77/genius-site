// Admin operations of the image library ("Gestion des images"). See src/lib/media.ts for the model.
import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { HomeSlot, MediaFolder } from '../lib/media'
import { homeDefaults } from '../lib/media'
import { derive } from './imagePipeline'
import { boostImageNames } from '../lib/service-images'
import type { Encoded } from './imagePipeline'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }

export type MediaItem = {
  id: string; name: string; alt: string; folder: MediaFolder; thumb: string; width: number; height: number; bytes: number
  source: 'upload' | 'url'; sourceUrl: string; updatedAt?: Timestamp
}
export type MediaMeta = { name: string; alt: string; folder: MediaFolder }
export type MediaImage = { full: Encoded; thumb: Encoded; source: 'upload' | 'url'; sourceUrl: string }

const clean = (m: MediaMeta): MediaMeta => ({ name: m.name.trim().slice(0, 80) || 'Image', alt: m.alt.trim().slice(0, 160), folder: m.folder })

export function useMediaList() {
  const [items, setItems] = useState<MediaItem[] | null>(null)
  useEffect(() => onSnapshot(query(collection(fs(), 'media'), orderBy('updatedAt', 'desc')),
    snap => setItems(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<MediaItem, 'id'>) }))), () => setItems([])), [])
  return items
}

export async function loadMediaSrc(id: string) {
  const snap = await getDoc(doc(fs(), 'mediaData', id))
  const src = snap.data()?.src
  if (typeof src !== 'string' || !src.startsWith('data:image/')) throw new Error('missing-image')
  return src
}

const imageFields = (img: MediaImage) => ({
  thumb: img.thumb.src, width: img.full.width, height: img.full.height, bytes: img.full.bytes, source: img.source, sourceUrl: img.source === 'url' ? img.sourceUrl : '',
})

export async function createMedia(meta: MediaMeta, img: MediaImage, uid: string) {
  const ref = doc(collection(fs(), 'media'))
  const batch = writeBatch(fs())
  batch.set(ref, { ...clean(meta), ...imageFields(img), createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid })
  batch.set(doc(fs(), 'mediaData', ref.id), { src: img.full.src })
  await batch.commit()
  return ref.id
}

export const updateMediaMeta = (id: string, meta: MediaMeta, uid: string) =>
  updateDoc(doc(fs(), 'media', id), { ...clean(meta), updatedAt: serverTimestamp(), updatedBy: uid })

// New picture for an existing library image (replace or re-crop). Services and formations that use
// it get the new version too; the home page reads it directly.
export async function replaceMediaImage(id: string, meta: MediaMeta, img: MediaImage, uid: string) {
  const batch = writeBatch(fs())
  batch.update(doc(fs(), 'media', id), { ...clean(meta), ...imageFields(img), updatedAt: serverTimestamp(), updatedBy: uid })
  batch.set(doc(fs(), 'mediaData', id), { src: img.full.src })
  await batch.commit()
  const [services, formations] = await Promise.all([
    getDocs(query(collection(fs(), 'serviceImages'), where('mediaId', '==', id))),
    getDocs(query(collection(fs(), 'formations'), where('coverMediaId', '==', id))),
  ])
  for (const s of services.docs) await applyMediaToService(s.id, id, img.full.src)
  for (const f of formations.docs) await applyMediaToFormation(f.id, id, img.full.src)
}

// Where an image is used: it cannot be deleted while this list is not empty.
export async function mediaUsage(id: string) {
  const [slots, services, formations, galleries] = await Promise.all([
    getDocs(query(collection(fs(), 'siteImages'), where('mediaId', '==', id))),
    getDocs(query(collection(fs(), 'serviceImages'), where('mediaId', '==', id))),
    getDocs(query(collection(fs(), 'formations'), where('coverMediaId', '==', id))),
    getDocs(query(collection(fs(), 'services'), where('gallery', 'array-contains', id))),
  ])
  const serviceNames = await Promise.all(services.docs.map(async s => {
    const d = await getDoc(doc(fs(), 'services', s.id)).catch(() => null)
    return `Service « ${String(d?.data()?.name ?? boostImageNames[s.id] ?? s.id)} »`
  }))
  return [
    ...slots.docs.map(s => `Accueil « ${homeDefaults[s.id as HomeSlot]?.label ?? s.id} »`),
    ...serviceNames,
    ...formations.docs.map(f => `Formation « ${String(f.data().title ?? f.id)} »`),
    ...galleries.docs.map(s => `Galerie du service « ${String(s.data().name ?? s.id)} »`),
  ]
}

export async function deleteMedia(id: string) {
  const used = await mediaUsage(id)
  if (used.length) { const e = new Error('in-use') as Error & { usage: string[] }; e.usage = used; throw e }
  const batch = writeBatch(fs())
  batch.delete(doc(fs(), 'media', id))
  batch.delete(doc(fs(), 'mediaData', id))
  await batch.commit()
}

// ---------- Places where images are used ----------
export function useHomeSlots() {
  const [slots, setSlots] = useState<Partial<Record<HomeSlot, string>>>({})
  useEffect(() => onSnapshot(collection(fs(), 'siteImages'),
    snap => setSlots(Object.fromEntries(snap.docs.map(d => [d.id, String(d.data().mediaId ?? '')])) as Partial<Record<HomeSlot, string>>), () => setSlots({})), [])
  return slots
}
export const assignHomeSlot = (slot: HomeSlot, mediaId: string, uid: string) =>
  setDoc(doc(fs(), 'siteImages', slot), { mediaId, updatedAt: serverTimestamp(), updatedBy: uid })
export const clearHomeSlot = (slot: HomeSlot) => deleteDoc(doc(fs(), 'siteImages', slot))

// Services keep their existing display (serviceImages = square thumbnail, serviceImagesFull = large
// image); mediaId remembers which library image they come from.
export function useServiceMediaIds() {
  const [ids, setIds] = useState<Record<string, string>>({})
  useEffect(() => onSnapshot(collection(fs(), 'serviceImages'),
    snap => setIds(Object.fromEntries(snap.docs.map(d => [d.id, String(d.data().mediaId ?? '')]))), () => setIds({})), [])
  return ids
}
export async function applyMediaToService(serviceId: string, mediaId: string, src?: string) {
  const image = src ?? await loadMediaSrc(mediaId)
  const thumb = await derive(image, 'service-thumb')
  const batch = writeBatch(fs())
  batch.set(doc(fs(), 'serviceImages', serviceId), { thumb, mediaId })
  batch.set(doc(fs(), 'serviceImagesFull', serviceId), { image })
  await batch.commit()
}

// Formations keep their existing display (thumb on the card, formationCovers = large fiche).
export async function applyMediaToFormation(formationId: string, mediaId: string, src?: string) {
  const image = src ?? await loadMediaSrc(mediaId)
  const thumb = await derive(image, 'formation-thumb')
  const batch = writeBatch(fs())
  batch.set(doc(fs(), 'formationCovers', formationId), { image })
  batch.update(doc(fs(), 'formations', formationId), { thumb, hasCover: true, coverMediaId: mediaId })
  await batch.commit()
  return thumb
}
export async function clearFormationCover(formationId: string) {
  const batch = writeBatch(fs())
  batch.delete(doc(fs(), 'formationCovers', formationId))
  batch.update(doc(fs(), 'formations', formationId), { thumb: '', hasCover: false, coverMediaId: '' })
  await batch.commit()
}
