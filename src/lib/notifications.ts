import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from './firebase'

// Notifications sent by the admin to the student (notifications/{id}, see firestore.rules).
export type Notification = { id: string; title: string; body: string; link: string; read: boolean; createdAt: number }

export function useMyNotifications(uid: string | undefined) {
  const [items, setItems] = useState<Notification[]>([])
  useEffect(() => {
    if (!db || !uid) { setItems([]); return }
    // Sorted here (no composite index needed for where + orderBy).
    return onSnapshot(query(collection(db, 'notifications'), where('userId', '==', uid)),
      snap => setItems(snap.docs.map(d => { const x = d.data(); return { id: d.id, title: String(x.title ?? ''), body: String(x.body ?? ''), link: String(x.link ?? ''), read: Boolean(x.read), createdAt: (x.createdAt as Timestamp | undefined)?.toMillis() ?? Date.now() } }).sort((a, b) => b.createdAt - a.createdAt)),
      () => setItems([]))
  }, [uid])
  return items
}

export const markRead = (id: string) => db ? updateDoc(doc(db, 'notifications', id), { read: true }) : Promise.resolve()

// ---------- Automatic notifications (phase 10) ----------
// Sent by the server (functions/notify.js). The admin turns each kind on/off (settings/notifications);
// the student can turn off the optional kinds (notificationPrefs/{uid}).
export const NOTIF_KINDS = [
  { key: 'inscription', label: 'Confirmation d’inscription', optional: false },
  { key: 'paiement', label: 'Confirmation de paiement', optional: false },
  { key: 'lecon', label: 'Nouvelle leçon disponible', optional: true },
  { key: 'rappel', label: 'Rappel d’apprentissage', optional: true },
  { key: 'termine', label: 'Formation terminée', optional: true },
  { key: 'examen', label: 'Résultat d’examen', optional: false },
  { key: 'certificat', label: 'Certificat disponible', optional: false },
] as const
export type NotifKind = typeof NOTIF_KINDS[number]['key']
export type OptionalKind = 'lecon' | 'rappel' | 'termine'
export type NotifSettings = Record<NotifKind, boolean> & { reminderDays: number }

export function useNotifSettings(enabled = true) {
  const [s, setS] = useState<NotifSettings | null>(null)
  useEffect(() => {
    if (!db || !enabled) return
    return onSnapshot(doc(db, 'settings', 'notifications'), snap => {
      const d = snap.data() ?? {}
      const out = { reminderDays: Number.isInteger(d.reminderDays) ? d.reminderDays : 7 } as NotifSettings
      for (const k of NOTIF_KINDS) out[k.key] = d[k.key] !== false
      setS(out)
    }, () => setS(null))
  }, [enabled])
  return s
}

export function useNotifPrefs(uid: string | undefined) {
  const [p, setP] = useState<Record<OptionalKind, boolean>>({ lecon: true, rappel: true, termine: true })
  useEffect(() => {
    if (!db || !uid) return
    return onSnapshot(doc(db, 'notificationPrefs', uid), snap => {
      const d = snap.data() ?? {}
      setP({ lecon: d.lecon !== false, rappel: d.rappel !== false, termine: d.termine !== false })
    }, () => {})
  }, [uid])
  return p
}

export const saveNotifPref = (uid: string, key: OptionalKind, value: boolean) =>
  db ? setDoc(doc(db, 'notificationPrefs', uid), { [key]: value, updatedAt: serverTimestamp() }, { merge: true }) : Promise.resolve()
