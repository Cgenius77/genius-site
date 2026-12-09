import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ExternalLink, Maximize, Minimize, RefreshCw, VideoOff } from 'lucide-react'
import { toEmbedUrl } from '../lib/formations'
import type { Lesson } from '../lib/formations'
import { playErrorMessage, playLink } from '../lib/bunny'
import type { BunnyError } from '../lib/bunny'

// One place that decides how a lesson's video is played.
// - Bunny Stream video (bunnyVideoId): the server checks the student's access and returns a signed
//   player link valid 2 hours (never a permanent public URL). Bunny's player adapts the quality to the
//   connection (HLS adaptive streaming), which matters on slow mobile networks.
// - Older lessons: YouTube / Vimeo / Google Drive link, kept during the migration and also used as a
//   fallback when the Bunny player cannot be reached.
const ALLOW = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen'

// viewer: shown as a moving watermark over the video (student e-mail + short id). It only discourages
// screen recording and makes a leaked recording traceable; it cannot prevent it.
export function LessonPlayer({ lesson, formationId, viewer = '' }: { lesson: Lesson; formationId: string; viewer?: string }) {
  if (lesson.bunnyVideoId) return <BunnyPlayer key={lesson.id} lesson={lesson} formationId={formationId} viewer={viewer} />
  return <LinkPlayer lesson={lesson} viewer={viewer} />
}

const POSITIONS = [['8%', '10%'], ['62%', '18%'], ['30%', '48%'], ['8%', '78%'], ['58%', '72%']] as const

// Our own fullscreen on the frame + watermark (the player's fullscreen would hide the watermark).
// Where element fullscreen does not exist (iPhone), the player's own fullscreen stays available.
function Shell({ viewer, title, children }: { viewer: string; title: string; children: (allowFs: boolean) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(0)
  const [full, setFull] = useState(false)
  const canFs = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled)
  useEffect(() => {
    if (!viewer) return
    const t = window.setInterval(() => setPos(p => (p + 1) % POSITIONS.length), 20000)
    return () => window.clearInterval(t)
  }, [viewer])
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggle = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void box.current?.requestFullscreen().catch(() => undefined) }
  return <div className="player-shell" ref={box}>
    {children(!canFs)}
    {viewer && <span className="player-watermark" aria-hidden="true" style={{ left: POSITIONS[pos][0], top: POSITIONS[pos][1] }}>{viewer}</span>}
    {canFs && <button type="button" className="player-fs" onClick={toggle} aria-label={full ? 'Quitter le plein écran' : `Plein écran : ${title}`}>{full ? <Minimize size={18} aria-hidden="true" /> : <Maximize size={18} aria-hidden="true" />}</button>}
  </div>
}

function LinkPlayer({ lesson, viewer }: { lesson: Lesson; viewer: string }) {
  if (!lesson.videoUrl) return null
  const embed = toEmbedUrl(lesson.videoUrl)
  if (!embed) return <a className="button button-ghost" href={lesson.videoUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> Ouvrir la vidéo</a>
  // key = lesson id: switching lessons always loads a fresh player (no video of another lesson left playing).
  return <Shell key={lesson.id} viewer={viewer} title={lesson.title}>{allowFs => <div className="video-frame">
    <iframe src={embed} title={`Vidéo : ${lesson.title}`} allow={allowFs ? ALLOW : ALLOW.replace('; fullscreen', '')} allowFullScreen={allowFs} referrerPolicy="strict-origin-when-cross-origin" />
  </div>}</Shell>
}

function BunnyPlayer({ lesson, formationId, viewer }: { lesson: Lesson; formationId: string; viewer: string }) {
  const [state, setState] = useState<{ url: string } | { error: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    setState(null)
    playLink(formationId, lesson.id)
      .then(r => { if (live) setState({ url: r.url }) })
      .catch((e: BunnyError) => { if (live) setState({ error: e.code ?? 'server' }) })
    return () => { live = false }
  }, [formationId, lesson.id, attempt])

  if (state === null) return <div className="video-frame video-empty" aria-busy="true"><p>Chargement de la vidéo…</p></div>
  if ('url' in state) return <Shell viewer={viewer} title={lesson.title}>{allowFs => <div className="video-frame">
    <iframe src={state.url} title={`Vidéo : ${lesson.title}`} allow={allowFs ? ALLOW : ALLOW.replace('; fullscreen', '')} allowFullScreen={allowFs} referrerPolicy="strict-origin-when-cross-origin" />
  </div>}</Shell>
  // Not available through Bunny: during the migration the old link (if any) still plays.
  const fatal = ['not-enrolled', 'suspended', 'auth'].includes(state.error)
  if (!fatal && lesson.videoUrl) return <LinkPlayer lesson={lesson} viewer={viewer} />
  return <div className="video-frame video-empty" role="alert">
    <VideoOff size={28} aria-hidden="true" />
    <p>{playErrorMessage(state.error)}</p>
    {!fatal && <button type="button" className="button button-ghost" onClick={() => setAttempt(a => a + 1)}><RefreshCw size={16} aria-hidden="true" /> Réessayer</button>}
  </div>
}
