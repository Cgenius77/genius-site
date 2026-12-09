// Quizzes, exams and certificates (phase 09), client side. Grading and certificates are decided by the
// server (functions/exams.js): this file only calls it and reads the student's own results.
import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { auth, db } from './firebase'

export type QuestionType = 'single' | 'multiple' | 'truefalse' | 'text'
export type ExamQuestion = { id: string; type: QuestionType; prompt: string; points: number; choices: { id: string; text: string }[] }
export type ExamSummary = { id: string; title: string; description: string; durationMinutes: number; passingScore: number; maxAttempts: number; questionCount: number; used: number; best: number | null; passed: boolean; pending: boolean; inProgress: string }
export type ExamStart = { attemptId: string; deadline: number | null; title: string; passingScore: number; questions: ExamQuestion[]; resumed: boolean }
export type ExamResult = { status: 'graded' | 'pending-review'; percent: number; passed: boolean; score?: number; maxScore?: number; passingScore?: number; expired?: boolean; detail?: Record<string, 'correct' | 'wrong' | 'review'>; certificate?: string }
export type Verification = { found: false } | { found: true; code: string; status: 'valid' | 'revoked'; holder: string; formationTitle: string; issuedAt: number }
export type Certificate = { code: string; userId: string; formationId: string; studentName: string; formationTitle: string; issuedAt: number; status: 'valid' | 'revoked'; revokedReason: string }

export async function academyApi<T>(path: string, body: Record<string, unknown> = {}, anonymous = false): Promise<T> {
  const user = auth?.currentUser
  if (!user && !anonymous) throw Object.assign(new Error('auth'), { code: 'auth' })
  let r: Response
  try {
    r = await fetch(`/api/academy/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${await user.getIdToken()}` } : {}) }, body: JSON.stringify(body) })
  } catch { throw Object.assign(new Error('network'), { code: 'network' }) }
  const data = await r.json().catch(() => null)
  if (data === null) throw Object.assign(new Error('unavailable'), { code: 'unavailable' })
  if (!r.ok) throw Object.assign(new Error(String(data.error)), { code: String(data.error ?? 'server'), data })
  return data as T
}
export const codeOf = (e: unknown) => (e as { code?: string })?.code ?? 'server'

export const listExams = (formationId: string) => academyApi<{ exams: ExamSummary[] }>('exam/list', { formationId })
export const startExam = (examId: string) => academyApi<ExamStart>('exam/start', { examId })
export const submitExam = (attemptId: string, answers: Record<string, string[] | string>) => academyApi<ExamResult>('exam/submit', { attemptId, answers })
export const claimCertificate = (formationId: string) => academyApi<{ code: string }>('certificate/claim', { formationId })
export const verifyCertificate = (code: string) => academyApi<Verification>('verify', { code }, true)

export const missingLabel: Record<string, string> = {
  'certificate-off': 'Cette formation ne délivre pas de certificat.',
  'not-enrolled': 'Votre inscription n’est pas active.',
  lessons: 'Terminez toutes les leçons.',
  exam: 'Réussissez l’examen final.',
}
export function examErrorMessage(code: string) {
  switch (code) {
    case 'no-attempts-left': return 'Vous avez utilisé toutes vos tentatives pour cet examen.'
    case 'not-enrolled': return 'Cet examen est réservé aux élèves inscrits.'
    case 'not-found': return 'Examen introuvable ou plus disponible.'
    case 'empty-exam': return 'Cet examen ne contient pas encore de questions.'
    case 'already-submitted': return 'Cette tentative a déjà été envoyée.'
    case 'network': return 'Connexion interrompue. Vos réponses sont gardées sur cet appareil : réessayez.'
    case 'unavailable': return 'Les examens ne sont pas encore disponibles.'
    default: return 'Une erreur est survenue. Réessayez dans un instant.'
  }
}

const ms = (v: unknown) => (v as { toMillis?: () => number } | undefined)?.toMillis?.() ?? (typeof v === 'number' ? v : 0)
const toCertificate = (id: string, d: Record<string, unknown>): Certificate => ({
  code: id, userId: String(d.userId ?? ''), formationId: String(d.formationId ?? ''), studentName: String(d.studentName ?? ''), formationTitle: String(d.formationTitle ?? ''),
  issuedAt: Number(d.issuedAtMs ?? 0) || ms(d.issuedAt), status: d.status === 'revoked' ? 'revoked' : 'valid', revokedReason: String(d.revokedReason ?? ''),
})
// The student's own certificates (Firestore rules: owner only).
export function useMyCertificates(uid: string | undefined) {
  const [items, setItems] = useState<Certificate[] | null>(null)
  useEffect(() => {
    if (!db || !uid) return
    return onSnapshot(query(collection(db, 'certificates'), where('userId', '==', uid)),
      snap => setItems(snap.docs.map(d => toCertificate(d.id, d.data())).sort((a, b) => b.issuedAt - a.issuedAt)), () => setItems([]))
  }, [uid])
  return items
}
export function useCertificate(code: string, enabled: boolean) {
  const [c, setC] = useState<Certificate | null | undefined>(undefined)
  useEffect(() => {
    if (!db || !code || !enabled) { setC(null); return }
    return onSnapshot(doc(db, 'certificates', code), s => setC(s.exists() ? toCertificate(s.id, s.data()) : null), () => setC(null))
  }, [code, enabled])
  return c
}
// Certificate design chosen in the admin (settings/certificates.design). Missing values = defaults.
export type CertTemplate = 'classique' | 'moderne' | 'elegant'
export type CertDesign = { template: CertTemplate; primary: string; accent: string; header: string; title: string; intro: string; body: string; showLogo: boolean; showQr: boolean }
export const DEFAULT_DESIGN: CertDesign = { template: 'classique', primary: '#6c4cf1', accent: '#14142b', header: 'GENIUS AGENCY ACADEMY', title: 'CERTIFICAT DE RÉUSSITE', intro: 'Ce certificat est décerné à', body: 'pour avoir suivi et réussi la formation', showLogo: true, showQr: true }
export const toDesign = (raw: unknown): CertDesign => {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const hex = (v: unknown, def: string) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def
  const txt = (v: unknown, def: string, max: number) => typeof v === 'string' && v.trim() ? v.slice(0, max) : def
  return {
    template: d.template === 'moderne' || d.template === 'elegant' ? d.template : 'classique',
    primary: hex(d.primary, DEFAULT_DESIGN.primary), accent: hex(d.accent, DEFAULT_DESIGN.accent),
    header: txt(d.header, DEFAULT_DESIGN.header, 60), title: txt(d.title, DEFAULT_DESIGN.title, 60),
    intro: txt(d.intro, DEFAULT_DESIGN.intro, 120), body: txt(d.body, DEFAULT_DESIGN.body, 120),
    showLogo: d.showLogo !== false, showQr: d.showQr !== false,
  }
}
export type CertDelivery = 'manual' | 'auto'
export type Signatory = { signatoryName: string; signatoryTitle: string; signature: string; delivery: CertDelivery; design: CertDesign }
const emptySignatory: Signatory = { signatoryName: '', signatoryTitle: '', signature: '', delivery: 'manual', design: DEFAULT_DESIGN }
export function useSignatory() {
  const [s, setS] = useState<Signatory | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(doc(db, 'settings', 'certificates'), d => setS({ signatoryName: String(d.get('signatoryName') ?? ''), signatoryTitle: String(d.get('signatoryTitle') ?? ''), signature: String(d.get('signature') ?? ''),
      delivery: d.get('delivery') === 'auto' ? 'auto' : 'manual', design: toDesign(d.get('design')) }), () => setS(emptySignatory))
  }, [])
  return s
}

// Manual delivery: the student's request (full name + WhatsApp), written by the server.
export type CertRequest = { status: 'pending' | 'issued' | 'sent'; fullName: string; whatsapp: string; code: string; createdAt: number }
export const requestCertificate = (formationId: string, fullName: string, whatsapp: string) =>
  academyApi<{ status: string; code?: string }>('certificate/request', { formationId, fullName, whatsapp })
export function useMyCertRequest(uid: string | undefined, formationId: string) {
  const [r, setR] = useState<CertRequest | null | undefined>(undefined)
  useEffect(() => {
    if (!db || !uid) { setR(null); return }
    return onSnapshot(doc(db, 'certificateRequests', `${uid}_${formationId}`), d => {
      if (!d.exists()) { setR(null); return }
      const x = d.data()
      setR({ status: x.status === 'sent' ? 'sent' : x.status === 'issued' ? 'issued' : 'pending', fullName: String(x.fullName ?? ''), whatsapp: String(x.whatsapp ?? ''), code: String(x.code ?? ''), createdAt: Number(x.createdAt ?? 0) })
    }, () => setR(null))
  }, [uid, formationId])
  return r
}
