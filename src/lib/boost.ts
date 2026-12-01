import { useEffect, useState } from 'react'
import { boostPlatforms as staticPlatforms } from '../data/boost'
import type { BoostOption, BoostPlan, BoostPlatform } from '../data/boost'
import { firebaseReady } from './firebase-config'

// Boost prices managed from the admin: settings/boost
//   facebookPlans : [{ id, title, duration, options: [{ views, price }] }]
//   tiktokDaily   : [{ views, price }]   (price for 24 h, multiplied by the number of days)
// While the document does not exist, the built-in grid (src/data/boost.ts) is shown.

export type BoostSettings = { facebookPlans: BoostPlan[]; tiktokDaily: BoostOption[] }

const toOption = (o: unknown): BoostOption | null => {
  const d = o as { views?: unknown; price?: unknown }
  const price = Number(d?.price)
  return typeof d?.views === 'string' && d.views.trim() && Number.isFinite(price) && price > 0 ? { views: d.views.trim(), price } : null
}
export function toBoostSettings(d: Record<string, unknown> | undefined): BoostSettings | null {
  if (!d) return null
  const plans = Array.isArray(d.facebookPlans) ? d.facebookPlans.map((p, i) => {
    const x = p as { id?: unknown; title?: unknown; duration?: unknown; options?: unknown[] }
    return { id: String(x.id ?? `plan-${i}`), title: String(x.title ?? ''), duration: String(x.duration ?? ''), options: (x.options ?? []).map(toOption).filter((o): o is BoostOption => Boolean(o)) }
  }).filter(p => p.title) : []
  const daily = Array.isArray(d.tiktokDaily) ? d.tiktokDaily.map(toOption).filter((o): o is BoostOption => Boolean(o)) : []
  return { facebookPlans: plans, tiktokDaily: daily }
}

export function defaultBoostSettings(): BoostSettings {
  const fb = staticPlatforms.find(p => p.id === 'facebook')
  const tt = staticPlatforms.find(p => p.id === 'tiktok')
  return {
    facebookPlans: fb?.mode === 'plans' ? fb.plans.map(p => ({ ...p, options: p.options.map(o => ({ ...o })) })) : [],
    tiktokDaily: tt?.mode === 'daily' ? tt.daily.map(o => ({ ...o })) : [],
  }
}

export function platformsFrom(s: BoostSettings): BoostPlatform[] {
  return [
    { id: 'facebook', name: 'Boostage Facebook', mode: 'plans', plans: s.facebookPlans },
    { id: 'tiktok', name: 'Boostage TikTok', mode: 'daily', daily: s.tiktokDaily },
  ]
}

// Lowest price of each platform (for "dès … HTG" labels).
export function boostFrom(platforms: BoostPlatform[]) {
  const fb = platforms.find(p => p.id === 'facebook'), tt = platforms.find(p => p.id === 'tiktok')
  const min = (xs: number[]) => xs.length ? Math.min(...xs) : null
  return {
    facebook: fb?.mode === 'plans' ? min(fb.plans.flatMap(p => p.options.map(o => o.price))) : null,
    tiktok: tt?.mode === 'daily' ? min(tt.daily.map(o => o.price)) : null,
  }
}

// One shared listener for the public site; Firebase is imported on demand.
let cache: BoostPlatform[] | null = null
const subscribers = new Set<(p: BoostPlatform[]) => void>()
let started = false
function start() {
  if (started || !firebaseReady || (window as { __PRERENDER__?: boolean }).__PRERENDER__) return
  started = true
  void Promise.all([import('./firebase'), import('firebase/firestore')]).then(([{ db }, fs]) => {
    if (!db) return
    fs.onSnapshot(fs.doc(db, 'settings', 'boost'), snap => {
      const settings = toBoostSettings(snap.data())
      cache = settings ? platformsFrom(settings) : null
      subscribers.forEach(fn => fn(cache ?? staticPlatforms))
    }, () => { /* keep the built-in grid */ })
  }).catch(() => { /* offline: built-in grid */ })
}

export function useBoostPlatforms() {
  const [platforms, setPlatforms] = useState<BoostPlatform[]>(cache ?? staticPlatforms)
  useEffect(() => {
    subscribers.add(setPlatforms)
    start()
    if (cache) setPlatforms(cache)
    return () => { subscribers.delete(setPlatforms) }
  }, [])
  return platforms
}
