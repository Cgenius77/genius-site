import { useEffect, useState } from 'react'
import { firebaseReady } from './firebase-config'

// Images of the moving collage behind the quote form of the home page.
// Managed from the admin: heroImages/{id} = { image (square WebP/JPEG data URL), order }.
// While that collection is empty, the built-in images below are shown.
export const MAX_HERO_IMAGES = 18
export const builtInHero = ['post-orange', 'sweat', 'tshirt-blanc', 'montre', 'casquette-bleu', 'logo', 'telephone', 'tshirt', 'post-bleu', 'tshirt-orange', 'montre-or', 'casquette-orange']
  .map(name => `/visuels/hero/${name}.webp`)

// Last admin selection, kept in the browser so returning visitors see it at once.
const CACHE_KEY = 'genius-hero-images'
function cached(): string[] | null {
  try { const v = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null'); return Array.isArray(v) && v.length ? v : null } catch { return null }
}

export function useHeroImages() {
  const [images, setImages] = useState(builtInHero)
  useEffect(() => {
    if (!firebaseReady || (window as { __PRERENDER__?: boolean }).__PRERENDER__) return
    const saved = cached()
    if (saved) setImages(saved)
    let active = true
    // After the page is displayed: Firebase is not needed for the first paint.
    const timer = setTimeout(() => {
      Promise.all([import('./firebase'), import('firebase/firestore')]).then(async ([{ db }, fs]) => {
        if (!db) return
        const snap = await fs.getDocs(fs.query(fs.collection(db, 'heroImages'), fs.orderBy('order'), fs.limit(MAX_HERO_IMAGES)))
        if (!active || snap.metadata.fromCache) return // offline: keep what is displayed
        const list = snap.docs.map(d => String(d.data().image ?? '')).filter(src => src.startsWith('data:image/'))
        const next = list.length ? list : builtInHero
        setImages(current => current.length === next.length && current.every((src, i) => src === next[i]) ? current : next)
        try { if (list.length) localStorage.setItem(CACHE_KEY, JSON.stringify(list)); else localStorage.removeItem(CACHE_KEY) } catch { /* storage full or blocked */ }
      }).catch(() => { /* keep the displayed images */ })
    }, 1200)
    return () => { active = false; clearTimeout(timer) }
  }, [])
  return images
}

// Three columns; short lists are repeated so that every column is tall enough to scroll.
export function heroColumns(images: string[]): string[][] {
  if (!images.length) return []
  return [0, 1, 2].map(c => {
    const own = images.filter((_, i) => i % 3 === c)
    for (let i = c; own.length < 4; i++) own.push(images[i % images.length])
    return own
  })
}
