import { useEffect, useState } from 'react'
import { firebaseReady } from './firebase-config'

// Image library managed in the admin ("Gestion des images").
//   media/{id}        { name, alt, folder, thumb (small preview), width, height, bytes, source, sourceUrl, … }
//   mediaData/{id}    { src }  the image itself (WebP data URL, under ~200 KB)
//   siteImages/{slot} { mediaId }  image chosen for a fixed place of the site (home page cards)
// Firebase is imported on demand so the home page stays light; without a chosen image the
// site keeps its built-in default visual.

export const MEDIA_FOLDERS = ['homepage', 'services', 'formations', 'media'] as const
export type MediaFolder = typeof MEDIA_FOLDERS[number]
export const folderLabels: Record<MediaFolder, string> = { homepage: 'Page d’accueil', services: 'Services', formations: 'Formations', media: 'Bibliothèque' }

export const HOME_SLOTS = ['home-paiements', 'home-marketing', 'home-design', 'home-formations'] as const
// Built-in cards above; a service category shown on the home page (admin) gets its own slot "home-{categoryId}".
export type HomeSlot = `home-${string}`
export type HomeDefault = { src: string; alt: string; position: string; label: string }

// Built-in visuals of the home page cards (16:9 crop of square visuals already on the site).
export const homeDefaults: Partial<Record<HomeSlot, HomeDefault>> = {
  'home-paiements': { src: '/visuels/hero/telephone.webp', alt: 'Téléphone affichant le logo Genius Agency', position: '50% 45%', label: 'Recharges, USDT et cartes cadeaux' },
  'home-marketing': { src: '/visuels/hero/post-orange.webp', alt: 'Publication Facebook aux couleurs de Genius Agency', position: '50% 40%', label: 'Boostage et marketing' },
  'home-design': { src: '/visuels/hero/casquette-bleu.webp', alt: 'Casquette personnalisée avec le logo Genius Agency', position: '50% 30%', label: 'Design et création digitale' },
  'home-formations': { src: '/visuels/hero/tshirt-blanc.webp', alt: 'Personne souriante portant un t-shirt Genius Agency', position: '50% 22%', label: 'Formations' },
}

export type SiteImage = { src: string; alt: string }

// Home page: the images chosen by the admin, read once per visit (a change appears on the next visit).
let homeCache: Partial<Record<HomeSlot, SiteImage>> | null = null
let homeLoading: Promise<Partial<Record<HomeSlot, SiteImage>>> | null = null
function loadHomeImages() {
  if (homeCache) return Promise.resolve(homeCache)
  if (!homeLoading) homeLoading = (async () => {
    const [{ db }, fs] = await Promise.all([import('./firebase'), import('firebase/firestore')])
    if (!db) return {}
    const slots = await fs.getDocs(fs.collection(db, 'siteImages'))
    const entries = await Promise.all(slots.docs.map(async s => {
      const mediaId = String(s.data().mediaId ?? '')
      if (!/^home-[a-z0-9-]{2,40}$/.test(s.id) || !mediaId) return null
      const [meta, data] = await Promise.all([fs.getDoc(fs.doc(db, 'media', mediaId)), fs.getDoc(fs.doc(db, 'mediaData', mediaId))])
      const src = String(data.data()?.src ?? '')
      if (!src.startsWith('data:image/')) return null
      return [s.id, { src, alt: String(meta.data()?.alt ?? '') }] as const
    }))
    homeCache = Object.fromEntries(entries.filter(e => e !== null))
    return homeCache
  })().catch(() => { homeLoading = null; return {} })
  return homeLoading
}

export function useHomeImages(enabled = true) {
  const [images, setImages] = useState<Partial<Record<HomeSlot, SiteImage>>>(homeCache ?? {})
  useEffect(() => {
    if (!enabled || !firebaseReady) return
    let alive = true
    void loadHomeImages().then(m => { if (alive) setImages(m) })
    return () => { alive = false }
  }, [enabled])
  return images
}

// Photo viewer of a service: small previews of its extra images, then each large image on demand.
export async function loadMediaPreviews(ids: string[]) {
  const [{ db }, fs] = await Promise.all([import('./firebase'), import('firebase/firestore')])
  if (!db) return []
  const docs = await Promise.all(ids.map(id => fs.getDoc(fs.doc(db, 'media', id)).catch(() => null)))
  return docs.flatMap(d => {
    const thumb = String(d?.data()?.thumb ?? '')
    return d && thumb.startsWith('data:image/') ? [{ id: d.id, thumb, caption: String(d.data()?.alt ?? '') }] : []
  })
}
export async function loadMediaFull(id: string): Promise<string | null> {
  const [{ db }, fs] = await Promise.all([import('./firebase'), import('firebase/firestore')])
  if (!db) return null
  try { const src = (await fs.getDoc(fs.doc(db, 'mediaData', id))).data()?.src; return typeof src === 'string' ? src : null } catch { return null }
}
