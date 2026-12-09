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
export type Signatory = { signatoryName: string; signatoryTitle: string; signature: string }
export function useSignatory() {
  const [s, setS] = useState<Signatory | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(doc(db, 'settings', 'certificates'), d => setS({ signatoryName: String(d.get('signatoryName') ?? ''), signatoryTitle: String(d.get('signatoryTitle') ?? ''), signature: String(d.get('signature') ?? '') }), () => setS({ signatoryName: '', signatoryTitle: '', signature: '' }))
  }, [])
  return s
}
