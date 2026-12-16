import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { ArrowDown, ArrowLeft, ArrowUp, Eye, EyeOff, Pencil, PlayCircle, Plus, Save, Sparkles, Trash2 } from 'lucide-react'
import { db } from '../lib/firebase'
import { GlassCard } from '../components/ui'
import { VideoDialog } from '../components/method-guide'
import { GUIDE_CATEGORIES, categoryLabel, isGuideUrl, useGuideVideos, useWelcomeVideo } from '../lib/guide'
import type { GuideCategory, GuideVideo } from '../lib/guide'
import { isShort, youtubeId, youtubeThumb } from '../lib/youtube'

// Admin: YouTube tutorials of the public Guide page (/guide) and the welcome video shown once to new visitors.
const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
type Feedback = { kind: 'idle' | 'busy' | 'error' | 'ok'; text?: string }
const Message = ({ state }: { state: Feedback }) => state.kind === 'error' ? <p className="form-error" role="alert">{state.text}</p>
  : state.kind === 'ok' ? <p className="form-success" role="status">{state.text}</p> : null
const BAD_URL = 'Lien invalide : collez un lien YouTube (youtube.com/watch?v=…, youtu.be/…, ou youtube.com/shorts/…).'

export function GuideManager() {
  return <div className="guide-admin">
    <WelcomeVideoCard />
    <GuideVideos />
  </div>
}

// ---------- Vidéo d'accueil ----------
function WelcomeVideoCard() {
  const current = useWelcomeVideo()
  const [enabled, setEnabled] = useState(false)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const [preview, setPreview] = useState(false)
  useEffect(() => {
    if (current === undefined || loaded) return
    setEnabled(current?.enabled ?? false); setUrl(current?.url ?? ''); setTitle(current?.title ?? ''); setText(current?.text ?? ''); setLoaded(true)
  }, [current, loaded])
  if (current === undefined) return <GlassCard className="guide-admin-card"><p className="optional">Chargement…</p></GlassCard>
  const id = youtubeId(url)
  const save = async () => {
    const u = url.trim(), t = title.trim().slice(0, 80), x = text.trim().slice(0, 200)
    if (u && !isGuideUrl(u)) { setState({ kind: 'error', text: BAD_URL }); return }
    if (enabled && !u) { setState({ kind: 'error', text: 'Ajoutez le lien de la vidéo avant d’activer la vidéo d’accueil.' }); return }
    // A new video is shown again to everyone (even visitors who closed the previous one).
    const changed = youtubeId(u) !== (current?.videoId ?? '')
    const version = Math.max(1, (current?.version ?? 0) + (changed && u ? 1 : 0))
    setState({ kind: 'busy' })
    try {
      await setDoc(doc(fs(), 'settings', 'welcomeVideo'), { enabled, url: u, title: t, text: x, version, updatedAt: serverTimestamp() })
      setState({ kind: 'ok', text: enabled ? 'Vidéo d’accueil enregistrée et activée.' : 'Enregistré. La vidéo d’accueil est désactivée.' })
    } catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }
  return <GlassCard className="guide-admin-card">
    <div className="guide-admin-head"><span className="acc-service-icon"><Sparkles size={18} aria-hidden="true" /></span>
      <div><h3>Vidéo d’accueil</h3><p className="field-hint">Apparaît une seule fois au visiteur qui arrive sur le site, avec une croix pour la fermer. Si vous changez de vidéo, elle réapparaît une fois pour tout le monde.</p></div></div>
    <label className="guide-switch"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.currentTarget.checked)} /> <span>{enabled ? 'Activée' : 'Désactivée'}</span></label>
    <div className="field"><label htmlFor="wv-url">Lien YouTube</label>
      <div className="field-control"><input id="wv-url" type="url" inputMode="url" value={url} maxLength={200} placeholder="https://www.youtube.com/watch?v=…" onChange={e => setUrl(e.currentTarget.value)} /></div>
      {url.trim() && <p className={id ? 'field-hint' : 'field-error'}>{id ? 'Vidéo reconnue.' : 'Ce lien n’est pas reconnu comme une vidéo YouTube.'}</p>}</div>
    {id && <button type="button" className="guide-admin-thumb" onClick={() => setPreview(true)} aria-label="Aperçu de la vidéo"><img src={youtubeThumb(id)} alt="" width={240} height={180} /><PlayCircle size={34} aria-hidden="true" /></button>}
    <div className="field"><label htmlFor="wv-title">Titre <span className="optional">(facultatif)</span></label>
      <div className="field-control"><input id="wv-title" value={title} maxLength={80} placeholder="Bienvenue sur Genius Agency HT" onChange={e => setTitle(e.currentTarget.value)} /></div></div>
    <div className="field"><label htmlFor="wv-text">Petit texte sous la vidéo <span className="optional">(facultatif)</span></label>
      <div className="field-control"><textarea id="wv-text" rows={2} value={text} maxLength={200} placeholder="Découvrez en 2 minutes comment utiliser le site." onChange={e => setText(e.currentTarget.value)} /></div></div>
    <Message state={state} />
    <div className="gallery-admin-actions">
      <button type="button" className="button button-primary" onClick={() => void save()} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button>
      {id && <button type="button" className="button button-ghost" onClick={() => setPreview(true)}><Eye size={18} aria-hidden="true" /> Aperçu</button>}
    </div>
    {preview && id && <VideoDialog id={id} title={title.trim() || 'Bienvenue sur Genius Agency HT'} vertical={isShort(url)} onClose={() => setPreview(false)} />}
  </GlassCard>
}

// ---------- Tutoriels de la page Guide ----------
type Draft = { id: string; title: string; description: string; url: string; category: GuideCategory; order: number; published: boolean }

function GuideVideos() {
  const videos = useGuideVideos(true)
  const [editing, setEditing] = useState<Draft | null>(null)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const [playing, setPlaying] = useState<GuideVideo | null>(null)
  if (videos === null) return <p className="optional">Chargement…</p>
  if (editing) return <GuideForm item={editing} onDone={() => setEditing(null)} />
  const add = () => setEditing({ id: '', title: '', description: '', url: '', category: 'compte', order: (videos.at(-1)?.order ?? 0) + 1, published: true })
  const move = async (i: number, step: number) => {
    const a = videos[i], b = videos[i + step]
    if (!a || !b) return
    try { await Promise.all([updateDoc(doc(fs(), 'guideVideos', a.id), { order: b.order }), updateDoc(doc(fs(), 'guideVideos', b.id), { order: a.order === b.order ? a.order + step : a.order })]) }
    catch { setState({ kind: 'error', text: 'Échec du déplacement.' }) }
  }
  const toggle = async (v: GuideVideo) => {
    try { await updateDoc(doc(fs(), 'guideVideos', v.id), { published: !v.published, updatedAt: serverTimestamp() }); setState({ kind: 'ok', text: v.published ? `« ${v.title} » est masquée.` : `« ${v.title} » est visible sur le site.` }) }
    catch { setState({ kind: 'error', text: 'Échec de la modification.' }) }
  }
  const remove = async (v: GuideVideo) => {
    if (!window.confirm(`Supprimer le tutoriel « ${v.title} » ?`)) return
    try { await deleteDoc(doc(fs(), 'guideVideos', v.id)); setState({ kind: 'ok', text: 'Tutoriel supprimé.' }) } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }
  const visible = videos.filter(v => v.published).length
  return <>
    <div className="gallery-admin-head">
      <div><h3>Tutoriels de la page Guide</h3><p className="field-hint">Affichés sur <a href="https://geniusagency.net/guide" target="_blank" rel="noreferrer">geniusagency.net/guide</a>, classés par thème, dans cet ordre. {videos.length ? `${visible} visible${visible > 1 ? 's' : ''} sur ${videos.length}.` : ''}</p></div>
      <div className="media-actions"><button type="button" className="chip" onClick={add}><Plus size={14} aria-hidden="true" /> Ajouter un tutoriel</button></div>
    </div>
    <Message state={state} />
    {videos.length === 0 ? <GlassCard><p>Aucun tutoriel pour le moment. La page Guide affiche un message d’attente.</p></GlassCard>
      : <ul className="fm-list">{videos.map((v, i) => <li key={v.id}><GlassCard className={`fm-row guide-admin-row ${v.published ? '' : 'is-hidden'}`}>
        <button type="button" className="guide-admin-mini" onClick={() => setPlaying(v)} aria-label={`Voir ${v.title}`}><img src={youtubeThumb(v.videoId)} alt="" width={96} height={54} loading="lazy" /></button>
        <div className="fm-info"><strong>{v.title}</strong><small>{categoryLabel(v.category)}{v.published ? '' : ' · Masquée'}</small></div>
        <div className="fm-actions">
          <button type="button" className="chip" disabled={i === 0} onClick={() => void move(i, -1)} aria-label={`Monter ${v.title}`}><ArrowUp size={14} aria-hidden="true" /></button>
          <button type="button" className="chip" disabled={i === videos.length - 1} onClick={() => void move(i, 1)} aria-label={`Descendre ${v.title}`}><ArrowDown size={14} aria-hidden="true" /></button>
          <button type="button" className="chip" onClick={() => void toggle(v)} aria-label={v.published ? `Masquer ${v.title}` : `Afficher ${v.title}`} title={v.published ? 'Masquer' : 'Afficher'}>{v.published ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}</button>
          <button type="button" className="chip" onClick={() => setEditing({ id: v.id, title: v.title, description: v.description, url: v.url, category: v.category, order: v.order, published: v.published })} aria-label={`Modifier ${v.title}`}><Pencil size={14} aria-hidden="true" /></button>
          <button type="button" className="chip chip-danger" onClick={() => void remove(v)} aria-label={`Supprimer ${v.title}`}><Trash2 size={14} aria-hidden="true" /></button>
        </div>
      </GlassCard></li>)}</ul>}
    {playing && <VideoDialog id={playing.videoId} title={playing.title} vertical={isShort(playing.url)} onClose={() => setPlaying(null)} />}
  </>
}

function GuideForm({ item, onDone }: { item: Draft; onDone: () => void }) {
  const [draft, setDraft] = useState(item)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const [preview, setPreview] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft(d => ({ ...d, [k]: v }))
  const id = youtubeId(draft.url)
  const save = async () => {
    const title = draft.title.trim().slice(0, 80), description = draft.description.trim().slice(0, 300), url = draft.url.trim()
    if (!title) { setState({ kind: 'error', text: 'Le titre est obligatoire.' }); return }
    if (!isGuideUrl(url)) { setState({ kind: 'error', text: BAD_URL }); return }
    setState({ kind: 'busy' })
    const ref = draft.id ? doc(fs(), 'guideVideos', draft.id) : doc(collection(fs(), 'guideVideos'))
    try { await setDoc(ref, { title, description, url, category: draft.category, order: draft.order, published: draft.published, updatedAt: serverTimestamp() }); onDone() }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }
  return <>
    <button type="button" className="back-link fm-back" onClick={onDone}><ArrowLeft size={16} aria-hidden="true" /> Tutoriels</button>
    <GlassCard className="auth-card pm-form">
      <h3>{item.id ? `Modifier « ${item.title} »` : 'Nouveau tutoriel'}</h3>
      <div className="field"><label htmlFor="gv-url">Lien YouTube</label>
        <div className="field-control"><input id="gv-url" type="url" inputMode="url" value={draft.url} maxLength={200} placeholder="https://www.youtube.com/watch?v=…" onChange={e => set('url', e.currentTarget.value)} /></div>
        {draft.url.trim() ? <p className={id ? 'field-hint' : 'field-error'}>{id ? 'Vidéo reconnue.' : 'Ce lien n’est pas reconnu comme une vidéo YouTube.'}</p>
          : <p className="field-hint">Sur YouTube : Partager → Copier le lien. Les Shorts sont acceptés.</p>}</div>
      {id && <button type="button" className="guide-admin-thumb" onClick={() => setPreview(true)} aria-label="Aperçu de la vidéo"><img src={youtubeThumb(id)} alt="" width={240} height={180} /><PlayCircle size={34} aria-hidden="true" /></button>}
      <div className="field"><label htmlFor="gv-title">Titre</label>
        <div className="field-control"><input id="gv-title" value={draft.title} maxLength={80} placeholder="Ex. Comment créer mon compte" onChange={e => set('title', e.currentTarget.value)} /></div></div>
      <div className="field"><label htmlFor="gv-cat">Thème</label>
        <div className="field-control"><select id="gv-cat" className="fm-select" value={draft.category} onChange={e => set('category', e.currentTarget.value as GuideCategory)}>
          {GUIDE_CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div></div>
      <div className="field"><label htmlFor="gv-desc">Description <span className="optional">(facultatif)</span></label>
        <div className="field-control"><textarea id="gv-desc" rows={3} value={draft.description} maxLength={300} placeholder="Ce que la vidéo explique" onChange={e => set('description', e.currentTarget.value)} /></div></div>
      <label className="guide-switch"><input type="checkbox" checked={draft.published} onChange={e => set('published', e.currentTarget.checked)} /> <span>{draft.published ? 'Visible sur le site' : 'Masquée (brouillon)'}</span></label>
      <Message state={state} />
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={() => void save()} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button>
        {id && <button type="button" className="button button-ghost" onClick={() => setPreview(true)}><Eye size={18} aria-hidden="true" /> Aperçu</button>}
      </div>
    </GlassCard>
    {preview && id && <VideoDialog id={id} title={draft.title.trim() || 'Aperçu'} vertical={isShort(draft.url)} onClose={() => setPreview(false)} />}
  </>
}
