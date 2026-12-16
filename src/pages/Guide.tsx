import { useMemo, useState } from 'react'
import { PlayCircle, Search, X } from 'lucide-react'
import { GUIDE_CATEGORIES, categoryLabel, useGuideVideos } from '../lib/guide'
import type { GuideVideo } from '../lib/guide'
import { isShort, youtubeThumb } from '../lib/youtube'
import { VideoDialog } from '../components/method-guide'
import { Section, whatsapp } from '../components/ui'

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function GuidePage() {
  return <GuideView videos={useGuideVideos()} />
}

export function GuideView({ videos }: { videos: GuideVideo[] | null }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('tout')
  const [playing, setPlaying] = useState<GuideVideo | null>(null)
  // Only the themes that have at least one video.
  const themes = useMemo(() => GUIDE_CATEGORIES.filter(([id]) => videos?.some(v => v.category === id)), [videos])
  const shown = useMemo(() => {
    const q = fold(query.trim())
    return (videos ?? []).filter(v => (category === 'tout' || v.category === category)
      && (!q || fold(`${v.title} ${v.description} ${categoryLabel(v.category)}`).includes(q)))
  }, [videos, query, category])
  const groups = category === 'tout' && !query.trim()
    ? themes.map(([id, label]) => ({ id, label, items: shown.filter(v => v.category === id) }))
    : [{ id: 'resultats', label: '', items: shown }]

  return <Section id="guide" heading="h1" label="GUIDE VIDÉO" title="Apprenez à utiliser le site en vidéo." description="Des tutoriels courts pour chaque étape : créer votre compte, déposer, recharger, acheter une formation et plus.">
    {videos === null ? <div className="guide-grid" aria-busy="true" aria-label="Chargement des vidéos">{[0, 1, 2].map(i => <div key={i} className="guide-card is-loading" />)}</div>
    : videos.length === 0 ? <div className="guide-empty glass"><PlayCircle size={28} aria-hidden="true" /><p>Les tutoriels vidéo arrivent bientôt. Besoin d'aide maintenant ? <a href={whatsapp('Bonjour Genius Agency, j’ai besoin d’aide pour utiliser le site.')} target="_blank" rel="noreferrer">Écrivez-nous sur WhatsApp</a>.</p></div>
    : <>
      <div className="guide-tools">
        <label className="guide-search"><Search size={18} aria-hidden="true" /><span className="sr-only">Rechercher un tutoriel</span>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un tutoriel…" />
          {query && <button type="button" className="guide-search-clear" onClick={() => setQuery('')} aria-label="Effacer la recherche"><X size={16} /></button>}
        </label>
        {themes.length > 1 && <div className="guide-chips" role="group" aria-label="Thèmes">
          <button type="button" className="guide-chip" aria-pressed={category === 'tout'} onClick={() => setCategory('tout')}>Tout</button>
          {themes.map(([id, label]) => <button key={id} type="button" className="guide-chip" aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}
        </div>}
      </div>
      {shown.length === 0 ? <p className="guide-none">Aucun tutoriel ne correspond à votre recherche.</p>
      : groups.filter(g => g.items.length).map(g => <div key={g.id} className="guide-group">
        {g.label && <h2 className="guide-group-title">{g.label}</h2>}
        <div className="guide-grid">{g.items.map(v => <GuideCard key={v.id} video={v} onPlay={() => setPlaying(v)} />)}</div>
      </div>)}
    </>}
    {playing && <VideoDialog id={playing.videoId} title={playing.title} vertical={isShort(playing.url)} onClose={() => setPlaying(null)} />}
  </Section>
}

function GuideCard({ video, onPlay }: { video: GuideVideo; onPlay: () => void }) {
  return <article className="guide-card glass">
    <button type="button" className="guide-thumb" onClick={onPlay} aria-label={`Regarder : ${video.title}`}>
      <img src={youtubeThumb(video.videoId)} alt="" loading="lazy" width={480} height={360} />
      <span className="guide-play" aria-hidden="true"><PlayCircle size={44} /></span>
    </button>
    <div className="guide-card-body">
      <span className="guide-tag">{categoryLabel(video.category)}</span>
      <h3>{video.title}</h3>
      {video.description && <p>{video.description}</p>}
      <button type="button" className="video-btn is-compact" onClick={onPlay}><PlayCircle size={16} aria-hidden="true" /> Regarder</button>
    </div>
  </article>
}
