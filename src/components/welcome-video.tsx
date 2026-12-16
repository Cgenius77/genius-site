import { useEffect, useRef, useState } from 'react'
import { PlayCircle, X } from 'lucide-react'
import { loadWelcomeVideo, markWelcomeSeen, welcomeSeen } from '../lib/guide'
import type { WelcomeVideo as Welcome } from '../lib/guide'
import { isShort, youtubeThumb } from '../lib/youtube'
import { href } from '../router'

// Video chosen in the admin (Guide vidéo → Vidéo d'accueil), shown once to a new visitor. Closing it
// (X, Esc, click outside, "Voir tous les guides") remembers the version in this browser; a new video
// chosen by the admin (new version) is shown again. Lite player: the YouTube iframe loads on "play".
export function WelcomeVideo() {
  const [video, setVideo] = useState<Welcome | null>(null)
  useEffect(() => {
    let alive = true
    loadWelcomeVideo().then(v => { if (alive && v?.enabled && v.videoId && v.version > 0 && !welcomeSeen(v.version)) setVideo(v) }).catch(() => {})
    return () => { alive = false }
  }, [])
  if (!video) return null
  return <WelcomeDialog video={video} onClose={() => { markWelcomeSeen(video.version); setVideo(null) }} />
}

export function WelcomeDialog({ video, onClose: close }: { video: Welcome; onClose: () => void }) {
  const [playing, setPlaying] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const closeLatest = useRef(close)
  closeLatest.current = close
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeLatest.current() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; previous?.focus?.() }
  }, [])
  const title = video.title || 'Bienvenue sur Genius Agency HT'
  return <div className="video-dialog welcome-video" role="dialog" aria-modal="true" aria-labelledby="welcome-video-title" onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className={`video-dialog-box welcome-box ${isShort(video.url) ? 'is-vertical' : ''}`}>
      <div className="video-dialog-head"><strong id="welcome-video-title">{title}</strong>
        <button ref={closeRef} type="button" className="icon-button" onClick={close} aria-label="Fermer la vidéo"><X size={18} /></button></div>
      <div className="video-frame">
        {playing ? <iframe src={`https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=1&rel=0&modestbranding=1`} title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        : <button type="button" className="welcome-play" onClick={() => setPlaying(true)} aria-label={`Lire la vidéo : ${title}`}>
          <img src={youtubeThumb(video.videoId)} alt="" width={480} height={360} />
          <span className="guide-play" aria-hidden="true"><PlayCircle size={60} /></span>
        </button>}
      </div>
      <div className="welcome-foot">
        {video.text && <p>{video.text}</p>}
        <a className="welcome-link" href={href('guide')} onClick={close}>Voir tous les guides vidéo</a>
      </div>
    </div>
  </div>
}
