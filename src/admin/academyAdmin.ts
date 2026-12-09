import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { toFormation } from '../lib/formations'
import type { Formation } from '../lib/formations'

// Academy administration (phase 06). Every write here is also checked by firestore.rules (admin only)
// and recorded by the server in adminLogs (Cloud Function triggers).
const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
const ms = (t: unknown) => (t as Timestamp | undefined)?.toMillis?.() ?? 0

export type Student = { id: string; fullName: string; email: string; phone: string; createdAt: number }
export type AdminEnrollment = { id: string; userId: string; formationId: string; formationName: string; orderId: string; status: 'active' | 'suspended'; source: string; note: string; createdAt: number; updatedAt: number }
export type AdminProgress = { id: string; userId: string; formationId: string; completed: string[]; lastLessonId: string; updatedAt: number }
export type AdminLog = { id: string; collection: string; docId: string; action: string; fields: string[]; before: Record<string, unknown> | null; after: Record<string, unknown> | null; actorRole: string; actorId: string; userId: string; at: number }
export type SentNotification = { id: string; userId: string; title: string; body: string; read: boolean; createdAt: number }

function useCollection<T>(path: string, map: (id: string, d: Record<string, unknown>) => T, build?: (c: ReturnType<typeof collection>) => ReturnType<typeof query>) {
  const [items, setItems] = useState<T[] | null>(null)
  useEffect(() => {
    if (!db) return
    const c = collection(db, path)
    return onSnapshot(build ? build(c) : c, snap => setItems(snap.docs.map(d => map(d.id, d.data() as Record<string, unknown>))), () => setItems([]))
  }, [path]) // eslint-disable-line react-hooks/exhaustive-deps
  return items
}

export const useStudents = () => useCollection<Student>('users', (id, d) => ({ id, fullName: String(d.fullName ?? ''), email: String(d.email ?? ''), phone: String(d.phone ?? ''), createdAt: ms(d.createdAt) }))
export const useAllEnrollments = () => useCollection<AdminEnrollment>('enrollments', (id, d) => ({
  id, userId: String(d.userId ?? ''), formationId: String(d.formationId ?? ''), formationName: String(d.formationName ?? ''), orderId: String(d.orderId ?? ''),
  status: d.status === 'suspended' ? 'suspended' : 'active', source: String(d.source ?? (d.orderId ? 'paiement' : 'manuel')), note: String(d.note ?? ''),
  createdAt: ms(d.createdAt), updatedAt: ms(d.updatedAt),
}))
export const useAllProgress = () => useCollection<AdminProgress>('progress', (id, d) => ({
  id, userId: String(d.userId ?? ''), formationId: String(d.formationId ?? ''), completed: Array.isArray(d.completed) ? d.completed.map(String) : [], lastLessonId: String(d.lastLessonId ?? ''), updatedAt: ms(d.updatedAt),
}))
export const useAdminFormations = () => useCollection<Formation>('formations', (id, d) => toFormation(id, d as Partial<Formation>))
export const useAdminLogs = () => useCollection<AdminLog>('adminLogs', (id, d) => ({
  id, collection: String(d.collection ?? ''), docId: String(d.docId ?? ''), action: String(d.action ?? ''), fields: Array.isArray(d.fields) ? d.fields.map(String) : [],
  before: (d.before ?? null) as AdminLog['before'], after: (d.after ?? null) as AdminLog['after'], actorRole: String(d.actorRole ?? ''), actorId: String(d.actorId ?? ''), userId: String(d.userId ?? ''), at: ms(d.at),
}), c => query(c, orderBy('at', 'desc'), limit(300)))
export const useSentNotifications = () => useCollection<SentNotification>('notifications', (id, d) => ({
  id, userId: String(d.userId ?? ''), title: String(d.title ?? ''), body: String(d.body ?? ''), read: Boolean(d.read), createdAt: ms(d.createdAt),
}), c => query(c, orderBy('createdAt', 'desc'), limit(300)))

// ---------- Actions ----------
// Manual / free access. An existing enrollment (even suspended) is re-activated, its order link kept.
export async function grantAccess(p: { userId: string; formation: Pick<Formation, 'id' | 'title'>; free: boolean; note: string; adminUid: string }) {
  const ref = doc(fs(), 'enrollments', `${p.userId}_${p.formation.id}`)
  const existing = await getDoc(ref)
  if (existing.exists()) {
    await updateDoc(ref, { status: 'active', note: p.note.slice(0, 300), updatedAt: serverTimestamp(), grantedBy: p.adminUid })
    return 'reactivated'
  }
  await setDoc(ref, {
    userId: p.userId, formationId: p.formation.id, formationName: p.formation.title, orderId: '',
    status: 'active', source: p.free ? 'gratuit' : 'manuel', note: p.note.slice(0, 300), grantedBy: p.adminUid,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  })
  return 'created'
}

export async function setAccessStatus(enrollmentId: string, status: 'active' | 'suspended', note: string, adminUid: string) {
  await updateDoc(doc(fs(), 'enrollments', enrollmentId), { status, note: note.slice(0, 300), updatedAt: serverTimestamp(), grantedBy: adminUid })
}

export async function sendNotification(p: { userIds: string[]; title: string; body: string; link: string; adminUid: string }) {
  for (const userId of p.userIds) {
    await addDoc(collection(fs(), 'notifications'), {
      userId, title: p.title.trim().slice(0, 120), body: p.body.trim().slice(0, 1000), link: p.link.trim().slice(0, 200),
      kind: 'admin', read: false, createdAt: serverTimestamp(), createdBy: p.adminUid,
    })
  }
}

// ---------- Statistics ----------
export const ACTIVE_DAYS = 30
export type StudentState = 'non-commence' | 'en-cours' | 'termine'
export function stateOf(done: number, total: number): StudentState { return done === 0 ? 'non-commence' : total > 0 && done >= total ? 'termine' : 'en-cours' }
export const stateLabel: Record<StudentState, string> = { 'non-commence': 'Pas commencé', 'en-cours': 'En cours', termine: 'Terminé' }
export const isActive = (lastActivity: number, now = Date.now()) => lastActivity > 0 && now - lastActivity <= ACTIVE_DAYS * 864e5
export const sourceLabel = (s: string) => ({ paiement: 'Paiement', manuel: 'Accès manuel', gratuit: 'Gratuit' } as Record<string, string>)[s] ?? s

// ---------- CSV export (opens in Excel / Google Sheets) ----------
export function downloadCsv(name: string, header: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => { const s = String(v ?? ''); return /[";\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const text = '﻿' + [header, ...rows].map(r => r.map(cell).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export const dateFr = (t: number) => t ? new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'

// ---------- Security (phase 08) ----------
// settings/academy.maxSessions: devices allowed at the same time per account (0 = no limit).
export function useAcademySettings() {
  const [max, setMax] = useState<number | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(doc(db, 'settings', 'academy'), s => setMax(Number(s.get('maxSessions') ?? 0) || 0), () => setMax(0))
  }, [])
  return max
}
export const saveMaxSessions = (maxSessions: number, adminUid: string) =>
  setDoc(doc(db!, 'settings', 'academy'), { maxSessions, updatedAt: serverTimestamp(), updatedBy: adminUid })

export type UserSessions = { active: { device: string; since: number; lastSeen: number }[]; refused24h: number; updatedAt: number }
export function useUserSessions(uid: string) {
  const [s, setS] = useState<UserSessions | null | undefined>(undefined)
  useEffect(() => {
    if (!db) return
    return onSnapshot(doc(db, 'userSessions', uid), snap => {
      if (!snap.exists()) { setS(null); return }
      const d = snap.data(), dayAgo = Date.now() - 864e5
      // Same 5-minute rule as the server (functions/academy.js SESSION_TTL).
      const alive = (d.active ?? []).filter((a: { lastSeen?: number }) => typeof a.lastSeen === 'number' && a.lastSeen > Date.now() - 5 * 60_000)
      setS({ active: alive.map((a: { device?: string; since?: number; lastSeen?: number }) => ({ device: String(a.device ?? ''), since: Number(a.since ?? 0), lastSeen: Number(a.lastSeen ?? 0) })), refused24h: (d.refused ?? []).filter((t: number) => t > dayAgo).length, updatedAt: ms(d.updatedAt) })
    }, () => setS(null))
  }, [uid])
  return s
}
// Frees every place of the account at once (all its devices must open the course again).
export const resetSessions = (uid: string) => deleteDoc(doc(db!, 'userSessions', uid))
