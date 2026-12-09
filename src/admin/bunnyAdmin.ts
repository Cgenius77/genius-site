// Admin side of Bunny Stream (phase 07). Every call goes through our server (functions/bunny.js), which
// checks that the caller is an admin; the Bunny API key never reaches the browser. The file itself is
// sent straight to Bunny with the official resumable upload protocol (TUS), authorised by a signature
// the server computed for that one video and that expires after a few hours.
import { Upload } from 'tus-js-client'
import { bunnyApi } from '../lib/bunny'

export type VideoStatus = 'created' | 'uploaded' | 'processing' | 'transcoding' | 'finished' | 'error' | 'upload-failed' | 'unknown'
export type BunnyVideo = { videoId: string; title: string; status: VideoStatus; progress: number; length: number; size: number; resolutions: string; created: string | null }

export const videoStatus = (id: string) => bunnyApi<BunnyVideo>('admin/status', { videoId: id })
export const videoPreview = (id: string) => bunnyApi<{ url: string }>('admin/preview', { videoId: id })
export const deleteVideo = (id: string) => bunnyApi<{ ok: true }>('admin/delete', { videoId: id })
export const listVideos = (page = 1) => bunnyApi<{ items: BunnyVideo[]; total: number; page: number; perPage: number }>('admin/list', { page })

export const ACCEPTED = 'video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,.mp4,.mov,.webm,.mkv,.avi'
export const MAX_BYTES = 8 * 1024 ** 3 // 8 GB: far above a normal lesson; protects against a wrong file

export type UploadHandle = { videoId: string; abort: () => void; done: Promise<string> }

// Creates the video on Bunny (through the server), then uploads the file in resumable chunks.
// A dropped connection is retried automatically; onProgress gets 0–100.
export async function uploadVideo(file: File, title: string, onProgress: (percent: number) => void): Promise<UploadHandle> {
  if (file.size > MAX_BYTES) throw Object.assign(new Error('too-big'), { code: 'too-big' })
  const t = await bunnyApi<{ videoId: string; libraryId: string; expires: number; signature: string; endpoint: string }>('admin/upload', { title })
  let upload: Upload | null = null
  const done = new Promise<string>((resolve, reject) => {
    upload = new Upload(file, {
      endpoint: t.endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      chunkSize: 50 * 1024 * 1024,
      headers: { AuthorizationSignature: t.signature, AuthorizationExpire: String(t.expires), VideoId: t.videoId, LibraryId: t.libraryId },
      metadata: { filetype: file.type || 'video/mp4', title },
      onProgress: (sent, total) => onProgress(total ? Math.min(100, Math.round(sent / total * 100)) : 0),
      onSuccess: () => resolve(t.videoId),
      onError: err => reject(Object.assign(new Error(String(err)), { code: 'upload-failed' })),
    })
    upload.findPreviousUploads().then(prev => { if (prev.length) upload!.resumeFromPreviousUpload(prev[0]); upload!.start() })
  })
  return { videoId: t.videoId, abort: () => { void upload?.abort(true) }, done }
}

export const statusLabel: Record<VideoStatus, string> = {
  created: 'En attente du fichier', uploaded: 'Fichier reçu', processing: 'Traitement…', transcoding: 'Encodage…',
  finished: 'Prête', error: 'Erreur d’encodage', 'upload-failed': 'Import échoué', unknown: 'Inconnu',
}
export const isReady = (s: VideoStatus) => s === 'finished'
export const isBroken = (s: VideoStatus) => s === 'error' || s === 'upload-failed'

export function adminVideoError(code: string) {
  switch (code) {
    case 'bunny-not-configured': case 'unavailable': return 'Bunny Stream n’est pas encore configuré (clés à enregistrer côté serveur).'
    case 'not-admin': return 'Action réservée aux administrateurs.'
    case 'in-use': return 'Cette vidéo est encore utilisée par une leçon : retirez-la de la leçon avant de la supprimer.'
    case 'too-big': return 'Fichier trop volumineux (8 Go maximum).'
    case 'network': return 'Connexion interrompue. Réessayez.'
    case 'upload-failed': return 'L’import a échoué. Réessayez : il reprendra là où il s’était arrêté.'
    case 'not-found': return 'Vidéo introuvable sur Bunny (peut-être supprimée).'
    default: return 'Erreur du service vidéo. Réessayez dans un instant.'
  }
}

export const fmtSize = (bytes: number) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} Go` : `${Math.max(0, Math.round(bytes / 1024 ** 2))} Mo`
export const fmtLength = (s: number) => s ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s` : '—'
