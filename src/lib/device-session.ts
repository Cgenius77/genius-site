// Lessons through the server + device sessions (phase 08), client side.
// The checks happen on the server (functions/academy.js): identity, enrollment in THIS formation,
// suspension, device session when the admin set a limit. This file asks for the lessons, gets a device
// session, says "still here" every 2 minutes and frees its place when the student leaves the course.
// With a device limit, a device that would go over it is REFUSED by the server (no take-over).
import { useCallback, useEffect, useRef, useState } from 'react'
import { collection, getDocs } from 'firebase/firestore'
import { auth, db } from './firebase'
import type { Lesson } from './formations'

export type CourseState = 'loading' | 'ok' | 'blocked' | 'ended' | 'error'
const key = (uid: string) => `genius-sid-${uid}`
const readSid = (uid: string) => { try { return localStorage.getItem(key(uid)) ?? '' } catch { return '' } }
const writeSid = (uid: string, sid: string) => { try { localStorage.setItem(key(uid), sid) } catch { /* private mode */ } }

async function post<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const user = auth?.currentUser
  if (!user) throw Object.assign(new Error('auth'), { code: 'auth' })
  let r: Response
  try {
    r = await fetch(`/api/academy/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify(body) })
  } catch { throw Object.assign(new Error('network'), { code: 'network' }) }
  const data = await r.json().catch(() => null)
  if (data === null) throw Object.assign(new Error('unavailable'), { code: 'unavailable' }) // server not published yet
  if (!r.ok) throw Object.assign(new Error(String(data.error)), { code: String(data.error ?? 'server'), data })
  return data as T
}
const codeOf = (e: unknown) => (e as { code?: string })?.code ?? 'server'

// Before the server endpoint is published (test site), read the lessons directly (Firestore rules apply).
async function directLessons(formationId: string): Promise<Lesson[]> {
  const snap = await getDocs(collection(db!, 'formationContent', formationId, 'lessons'))
  return snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Lesson, 'id'>) })).sort((a, b) => a.order - b.order)
}

export function useCourseLessons(uid: string | undefined, formationId: string, enabled: boolean) {
  const [state, setState] = useState<CourseState>('loading')
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [devices, setDevices] = useState<string[]>([])
  const [max, setMax] = useState(0)
  const [error, setError] = useState('')
  const busy = useRef(false)
  const inside = useRef(false)

  const load = useCallback(async () => {
    if (!uid || busy.current) return
    busy.current = true; setState('loading')
    try {
      const s = await post<{ sid: string; maxSessions: number }>('session', { sid: readSid(uid) })
      writeSid(uid, s.sid); setMax(s.maxSessions); inside.current = true
      const r = await post<{ lessons: Lesson[] }>('lessons', { formationId, sid: s.sid })
      setLessons(r.lessons); setState('ok')
    } catch (e) {
      const code = codeOf(e), data = (e as { data?: { maxSessions?: number; devices?: string[] } }).data
      if (code === 'unavailable') {
        try { setLessons(await directLessons(formationId)); setState('ok') } catch { setError('denied'); setState('error') }
      } else if (code === 'device-limit') { setMax(Number(data?.maxSessions ?? 1)); setDevices(data?.devices ?? []); setState('blocked') }
      else if (code === 'session-ended' || code === 'no-session') { inside.current = false; setState('ended') }
      else { setError(code); setState('error') }
    } finally { busy.current = false }
  }, [uid, formationId])

  useEffect(() => { if (enabled && uid) void load() }, [enabled, uid, load])

  // "Still here" every 2 minutes while the course is open; the place is freed when the student leaves.
  useEffect(() => {
    if (!uid || !enabled || state !== 'ok' || !inside.current) return
    const ping = () => post('ping', { sid: readSid(uid) }).catch(e => { if (codeOf(e) === 'session-ended') { inside.current = false; setState('ended') } })
    const timer = window.setInterval(ping, 120_000)
    const release = () => {
      if (!inside.current) return
      inside.current = false
      const user = auth?.currentUser
      // keepalive: the request still leaves when the tab is closing.
      void user?.getIdToken().then(t => fetch('/api/academy/release', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify({ sid: readSid(uid) }) })).catch(() => undefined)
    }
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) void load() } // back from the browser cache
    window.addEventListener('pagehide', release)
    window.addEventListener('pageshow', onShow)
    return () => { window.clearInterval(timer); window.removeEventListener('pagehide', release); window.removeEventListener('pageshow', onShow); release() }
  }, [uid, enabled, state, load])

  return { state, lessons, max, devices, error, retry: load }
}

export function courseErrorMessage(code: string) {
  switch (code) {
    case 'network': return 'Connexion Internet interrompue. Vérifiez votre connexion puis réessayez.'
    case 'auth': return 'Votre session a expiré. Reconnectez-vous.'
    case 'too-many': return 'Trop de tentatives en peu de temps. Patientez une minute puis réessayez.'
    case 'suspended': return 'Votre accès à cette formation est suspendu.'
    case 'not-enrolled': case 'denied': return 'Cette formation est réservée aux élèves inscrits.'
    default: return 'Impossible de charger les leçons pour le moment. Réessayez dans un instant.'
  }
}
