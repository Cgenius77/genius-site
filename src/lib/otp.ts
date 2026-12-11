import type { User } from 'firebase/auth'

// Accounts created from this moment on must confirm their e-mail with a 6-digit code before using
// their space (Mon compte, dépôts, paiements, cours). Older accounts are left as they are.
export const OTP_SINCE = Date.parse('2026-12-11T03:06:00Z')

export const needsOtp = (user: User | null) =>
  !!user && !user.emailVerified && Date.parse(user.metadata.creationTime ?? '') >= OTP_SINCE

export type OtpResult = { sent?: boolean; verified?: boolean; error?: string; retryIn?: number; left?: number }

// Talks only to OUR server (functions/otp.js, reached at /api/otp/…): the e-mail key never reaches the site.
export async function otpCall(user: User, action: 'send' | 'verify', body: Record<string, string> = {}): Promise<OtpResult> {
  let r: Response
  try {
    r = await fetch(`/api/otp/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify(body),
    })
  } catch { return { error: 'network' } }
  try { return await r.json() as OtpResult } catch { return { error: 'server' } }
}

export function otpMessage(result: OtpResult) {
  switch (result.error) {
    case 'wait': return `Patientez ${result.retryIn ?? 60} s avant de demander un nouveau code.`
    case 'too-many': return 'Trop de codes demandés. Réessayez dans une heure.'
    case 'format': return 'Le code contient 6 chiffres.'
    case 'wrong': return `Code incorrect. Il vous reste ${result.left ?? 0} essai${(result.left ?? 0) > 1 ? 's' : ''}.`
    case 'locked': return 'Trop d’essais. Demandez un nouveau code.'
    case 'expired': return 'Ce code a expiré. Demandez un nouveau code.'
    case 'no-code': return 'Aucun code valide. Demandez un nouveau code.'
    case 'mail': return 'L’e-mail n’a pas pu être envoyé. Réessayez dans un instant.'
    case 'network': return 'Problème de connexion internet. Réessayez.'
    case 'auth': return 'Votre session a expiré. Reconnectez-vous.'
    default: return 'Une erreur est survenue. Réessayez.'
  }
}
