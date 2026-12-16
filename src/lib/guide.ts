import { useEffect, useState } from 'react'
import { firebaseReady } from './firebase-config'
import { youtubeId } from './youtube'

// Video guide (YouTube tutorials), managed in the admin (Guide vidéo).
//   guideVideos/{id}      : title, description, url, category, order, published, updatedAt
//   settings/welcomeVideo : enabled, url, title, text, version, updatedAt (popup shown once to new visitors)
export const GUIDE_CATEGORIES = [
  ['compte', 'Compte et connexion'],
  ['depots', 'Dépôts et retraits'],
  ['recharges', 'Recharges'],
  ['formations', 'Formations'],
  ['services', 'Services'],
  ['autre', 'Autres'],
] as const
export type GuideCategory = typeof GUIDE_CATEGORIES[number][0]
export const categoryLabel = (c: string) => GUIDE_CATEGORIES.find(([id]) => id === c)?.[1] ?? 'Autres'
const isCategory = (c: unknown): c is GuideCategory => GUIDE_CATEGORIES.some(([id]) => id === c)

export type GuideVideo = { id: string; title: string; description: string; url: string; videoId: string; category: GuideCategory; order: number; published: boolean }
export type WelcomeVideo = { enabled: boolean; url: string; videoId: string; title: string; text: string; version: number }

// Same check in firestore.rules (guideVideos, settings/welcomeVideo).
export const YOUTUBE_URL = /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)[A-Za-z0-9_-]{11}([?&#/][^\s]*)?$/
export const isGuideUrl = (url: string) => YOUTUBE_URL.test(url.trim()) && url.trim().length <= 200 && youtubeId(url) !== ''

export const toGuideVideo = (id: string, d: Record<string, unknown>): GuideVideo | null => {
  const url = String(d.url ?? '').trim()
  const videoId = youtubeId(url)
  if (!videoId) return null
  return {
    id, url, videoId, title: String(d.title ?? ''), description: String(d.description ?? ''),
    category: isCategory(d.category) ? d.category : 'autre', order: Number(d.order ?? 0), published: d.published === true,
  }
}

const sortVideos = (a: GuideVideo, b: GuideVideo) => a.order - b.order || a.title.localeCompare(b.title)

// Visitors only get the published videos (the rules refuse the others); the admin gets all of them.
export function useGuideVideos(all = false) {
  const [videos, setVideos] = useState<GuideVideo[] | null>(null)
  useEffect(() => {
    if (!firebaseReady) { setVideos([]); return }
    let stop: (() => void) | undefined
    let alive = true
    void Promise.all([import('./firebase'), import('firebase/firestore')]).then(([{ db }, fs]) => {
      if (!db || !alive) { setVideos([]); return }
      const col = fs.collection(db, 'guideVideos')
      stop = fs.onSnapshot(all ? col : fs.query(col, fs.where('published', '==', true)),
        snap => setVideos(snap.docs.map(d => toGuideVideo(d.id, d.data())).filter((v): v is GuideVideo => v !== null).sort(sortVideos)),
        () => setVideos([]))
    }).catch(() => setVideos([]))
    return () => { alive = false; stop?.() }
  }, [all])
  return videos
}

export const toWelcomeVideo = (d: Record<string, unknown> | undefined): WelcomeVideo => {
  const url = String(d?.url ?? '').trim()
  return {
    enabled: d?.enabled === true, url, videoId: youtubeId(url), title: String(d?.title ?? ''),
    text: String(d?.text ?? ''), version: Number(d?.version ?? 0) || 0,
  }
}

// One read (no live listener): the popup only needs it once per visit.
export async function loadWelcomeVideo(): Promise<WelcomeVideo | null> {
  if (!firebaseReady) return null
  const [{ db }, fs] = await Promise.all([import('./firebase'), import('firebase/firestore')])
  if (!db) return null
  const snap = await fs.getDoc(fs.doc(db, 'settings', 'welcomeVideo'))
  return snap.exists() ? toWelcomeVideo(snap.data()) : null
}

export function useWelcomeVideo() {
  const [value, setValue] = useState<WelcomeVideo | null | undefined>(undefined)
  useEffect(() => {
    if (!firebaseReady) { setValue(null); return }
    let stop: (() => void) | undefined
    let alive = true
    void Promise.all([import('./firebase'), import('firebase/firestore')]).then(([{ db }, fs]) => {
      if (!db || !alive) { setValue(null); return }
      stop = fs.onSnapshot(fs.doc(db, 'settings', 'welcomeVideo'), snap => setValue(snap.exists() ? toWelcomeVideo(snap.data()) : null), () => setValue(null))
    }).catch(() => setValue(null))
    return () => { alive = false; stop?.() }
  }, [])
  return value
}

// The visitor saw this version of the welcome video (closed it). A new video (new version) is shown again.
const SEEN_KEY = 'genius:welcome-seen'
export const welcomeSeen = (version: number) => { try { return Number(localStorage.getItem(SEEN_KEY) ?? -1) >= version } catch { return true } }
export const markWelcomeSeen = (version: number) => { try { localStorage.setItem(SEEN_KEY, String(version)) } catch { /* private mode */ } }
