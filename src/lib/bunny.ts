// Bunny Stream (phase 07): the site only talks to OUR server (/api/bunny/…, functions/bunny.js),
// which holds the Bunny keys. A student receives a short-lived signed player link after the server
// checked the enrollment; nothing here can open a paid video on its own.
import { auth } from './firebase'

// Bunny Stream is ready but NOT active yet (decision of 9 Dec. 2026: YouTube / Vimeo for now).
// To activate: create the Bunny library, set the 3 server secrets, enable the `bunny` export in
// functions/index.js, deploy it, then set this to true and publish the sites.
export const BUNNY_ENABLED = false

export type BunnyError = Error & { code: string; data?: Record<string, unknown> }

export async function bunnyApi<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const user = auth?.currentUser
  if (!user) throw Object.assign(new Error('auth'), { code: 'auth' })
  let r: Response
  try {
    r = await fetch(`/api/bunny/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify(body),
    })
  } catch { throw Object.assign(new Error('network'), { code: 'network' }) }
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(String(data.error ?? 'server')), { code: String(data.error ?? (r.status === 404 ? 'unavailable' : 'server')), data })
  return data as T
}

export const playLink = (formationId: string, lessonId: string) => bunnyApi<{ url: string; expires: number }>('play', { formationId, lessonId })

export function playErrorMessage(code: string) {
  switch (code) {
    case 'network': return 'Connexion Internet interrompue. Vérifiez votre connexion puis réessayez.'
    case 'auth': return 'Votre session a expiré. Reconnectez-vous pour regarder la vidéo.'
    case 'not-enrolled': return 'Cette vidéo est réservée aux élèves inscrits à la formation.'
    case 'suspended': return 'Votre accès à cette formation est suspendu.'
    case 'no-video': return 'La vidéo de cette leçon n’est pas encore disponible.'
    case 'bunny-not-configured': case 'unavailable': return 'Le lecteur vidéo n’est pas encore disponible.'
    default: return 'Impossible de charger la vidéo pour le moment.'
  }
}
