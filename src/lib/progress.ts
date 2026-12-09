import { useEffect, useState } from 'react'
import { collection, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { db } from './firebase'

// ---------- Learning progress (Firestore) ----------
// progress/{uid}_{formationId}: { userId, formationId, completed: lessonIds[], lastLessonId, notes: { lessonId: text }, updatedAt }
// Written only by the student for a formation they are enrolled in (firestore.rules). Progress counts
// lessons MARKED as finished, never lessons merely opened.
export type Progress = { completed: string[]; lastLessonId: string; notes: Record<string, string> }
export const emptyProgress: Progress = { completed: [], lastLessonId: '', notes: {} }
export const NOTE_MAX = 5000

const progressId = (uid: string, fid: string) => `${uid}_${fid}`
const toProgress = (d: Record<string, unknown> | undefined): Progress => ({
  completed: Array.isArray(d?.completed) ? d.completed.filter((x): x is string => typeof x === 'string') : [],
  lastLessonId: typeof d?.lastLessonId === 'string' ? d.lastLessonId : '',
  notes: d?.notes && typeof d.notes === 'object' ? Object.fromEntries(Object.entries(d.notes as Record<string, unknown>).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {},
})

// Checkmarks saved on this device by the previous version of the course page (localStorage).
const legacyKey = (fid: string) => `genius-done-${fid}`
function readLegacy(fid: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(legacyKey(fid)) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [] } catch { return [] }
}

export async function saveProgress(uid: string, fid: string, p: Progress) {
  if (!db) throw new Error('firebase-not-configured')
  await setDoc(doc(db, 'progress', progressId(uid, fid)), {
    userId: uid, formationId: fid, completed: [...new Set(p.completed)].slice(0, 500), lastLessonId: p.lastLessonId,
    notes: Object.fromEntries(Object.entries(p.notes).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.slice(0, NOTE_MAX)])),
    updatedAt: serverTimestamp(),
  })
}

// Live progress of one formation. On first use, the old on-device checkmarks are imported once.
export function useProgress(uid: string | undefined, fid: string, enabled: boolean) {
  const [state, setState] = useState<{ progress: Progress; loading: boolean; error: boolean }>({ progress: emptyProgress, loading: true, error: false })
  useEffect(() => {
    if (!db || !uid || !fid || !enabled) return
    const firestore = db
    const ref = doc(firestore, 'progress', progressId(uid, fid))
    let imported = false
    return onSnapshot(ref, snap => {
      if (!snap.exists() && !imported) {
        imported = true
        const legacy = readLegacy(fid)
        if (legacy.length) {
          saveProgress(uid, fid, { ...emptyProgress, completed: legacy })
            .then(() => { try { localStorage.removeItem(legacyKey(fid)) } catch { /* ignore */ } })
            .catch(() => { /* kept on the device, retried next time */ })
        }
      }
      setState({ progress: toProgress(snap.data()), loading: false, error: false })
    }, () => setState(s => ({ ...s, loading: false, error: true })))
  }, [uid, fid, enabled])
  return state
}

// Progress of all the student's formations (dashboard).
export function useMyProgress(uid: string | undefined) {
  const [items, setItems] = useState<Record<string, Progress & { updatedAt: number }>>({})
  useEffect(() => {
    if (!db || !uid) { setItems({}); return }
    return onSnapshot(query(collection(db, 'progress'), where('userId', '==', uid)),
      snap => setItems(Object.fromEntries(snap.docs.map(d => {
        const data = d.data()
        return [String(data.formationId), { ...toProgress(data), updatedAt: (data.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0 }]
      }))),
      () => setItems({}))
  }, [uid])
  return items
}

export async function readProgress(uid: string, fid: string) {
  if (!db) return emptyProgress
  const snap = await getDoc(doc(db, 'progress', progressId(uid, fid)))
  return toProgress(snap.data())
}

// Percentage from lessons that still exist and are marked as finished.
export function percentOf(completed: string[], lessonIds: string[]) {
  if (!lessonIds.length) return 0
  const set = new Set(completed)
  return Math.round(lessonIds.filter(id => set.has(id)).length / lessonIds.length * 100)
}
