import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, Film, Link2Off, RefreshCw, Replace, Trash2, Upload, X } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { ACCEPTED, adminVideoError, deleteVideo, fmtLength, fmtSize, isBroken, isReady, listVideos, statusLabel, uploadVideo, videoPreview, videoStatus } from './bunnyAdmin'
import type { BunnyVideo, UploadHandle } from './bunnyAdmin'

const codeOf = (e: unknown) => (e as { code?: string })?.code ?? 'server'

// ---------- Upload with progress (shared by the library and the lesson form) ----------
function UploadButton({ label, defaultTitle, onUploaded }: { label: string; defaultTitle: string; onUploaded: (videoId: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const handle = useRef<UploadHandle | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  useEffect(() => () => handle.current?.abort(), [])
  const start = async (file: File) => {
    setError(''); setProgress(0)
    try {
      handle.current = await uploadVideo(file, (defaultTitle || file.name).slice(0, 200), setProgress)
      const id = await handle.current.done
      onUploaded(id)
    } catch (e) { setError(adminVideoError(codeOf(e))) }
    finally { handle.current = null; setProgress(null) }
  }
  return <div className="bv-upload">
    <input ref={input} type="file" accept={ACCEPTED} hidden onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void start(f) }} />
    {progress === null
      ? <button type="button" className="chip" onClick={() => input.current?.click()}><Upload size={14} aria-hidden="true" /> {label}</button>
      : <div className="bv-progress" role="status">
          <div className="bv-bar"><span style={{ width: `${progress}%` }} /></div>
          <small>Import : {progress} % — gardez cette page ouverte.</small>
          <button type="button" className="chip chip-danger" onClick={() => { handle.current?.abort(); setProgress(null) }}><X size={14} aria-hidden="true" /> Annuler</button>
        </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>
}

// Polls Bunny until the video is encoded (or failed).
function useVideoStatus(videoId: string) {
  const [video, setVideo] = useState<BunnyVideo | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!videoId) { setVideo(null); return }
    let live = true, timer = 0
    const tick = () => videoStatus(videoId).then(v => {
      if (!live) return
      setVideo(v); setError('')
      if (!isReady(v.status) && !isBroken(v.status)) timer = window.setTimeout(tick, 5000)
    }).catch(e => { if (live) setError(adminVideoError(codeOf(e))) })
    tick()
    return () => { live = false; window.clearTimeout(timer) }
  }, [videoId])
  return { video, error }
}

function StatusPill({ v }: { v: BunnyVideo }) {
  const cls = isReady(v.status) ? 'status-paid' : isBroken(v.status) ? 'status-rejected' : 'status-pending'
  return <span className={`status ${cls}`}>{statusLabel[v.status]}{!isReady(v.status) && !isBroken(v.status) && v.progress > 0 ? ` ${v.progress} %` : ''}</span>
}

function Preview({ videoId, onClose }: { videoId: string; onClose: () => void }) {
  const [url, setUrl] = useState(''), [error, setError] = useState('')
  useEffect(() => { videoPreview(videoId).then(r => setUrl(r.url)).catch(e => setError(adminVideoError(codeOf(e)))) }, [videoId])
  return <div className="bv-preview">
    {error ? <p className="form-error">{error}</p> : url ? <div className="video-frame"><iframe src={url} title="Aperçu de la vidéo" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div> : <p className="optional">Chargement…</p>}
    <button type="button" className="chip" onClick={onClose}><X size={14} aria-hidden="true" /> Fermer l’aperçu</button>
  </div>
}

// ---------- Field in the lesson form ----------
export function BunnyVideoField({ value, title, onChange }: { value: string; title: string; onChange: (videoId: string) => void }) {
  const { video, error } = useVideoStatus(value)
  const [preview, setPreview] = useState(false)
  const [picking, setPicking] = useState(false)
  return <div className="field bv-field">
    <label>Vidéo Bunny Stream <span className="optional">(recommandé · protégée, réservée aux inscrits)</span></label>
    {value ? <div className="bv-current">
      <Film size={18} aria-hidden="true" />
      <div className="fm-info"><strong>{video?.title ?? 'Vidéo liée'}</strong>
        <small>{video ? <><StatusPill v={video} /> {fmtLength(video.length)}{video.size ? ` · ${fmtSize(video.size)}` : ''}</> : error || 'Lecture du statut…'}</small></div>
      <div className="gallery-admin-actions">
        {video && isReady(video.status) && <button type="button" className="chip" onClick={() => setPreview(p => !p)}><Eye size={14} aria-hidden="true" /> Aperçu</button>}
        <UploadButton label="Remplacer" defaultTitle={title} onUploaded={onChange} />
        <button type="button" className="chip" onClick={() => { if (window.confirm('Retirer cette vidéo de la leçon ? Elle reste dans la bibliothèque vidéo.')) onChange('') }}><Link2Off size={14} aria-hidden="true" /> Retirer</button>
      </div>
    </div> : <div className="bv-actions">
      <UploadButton label="Importer depuis l’ordinateur" defaultTitle={title} onUploaded={onChange} />
      <button type="button" className="chip" onClick={() => setPicking(p => !p)}><Film size={14} aria-hidden="true" /> Choisir dans la bibliothèque</button>
    </div>}
    {video && isBroken(video.status) && <p className="form-error">Bunny n’a pas pu traiter ce fichier. Remplacez-le par un autre (MP4 conseillé).</p>}
    {value && video && !isReady(video.status) && !isBroken(video.status) && <p className="field-hint">Encodage en cours chez Bunny : vous pouvez enregistrer la leçon, la vidéo sera visible dès qu’elle sera prête.</p>}
    {preview && value && <Preview videoId={value} onClose={() => setPreview(false)} />}
    {picking && !value && <VideoPicker onPick={id => { onChange(id); setPicking(false) }} />}
    <p className="field-hint">Remplacer ne supprime pas l’ancienne vidéo : supprimez-la ensuite dans « Vidéos (Bunny) » si elle ne sert plus.</p>
  </div>
}

function VideoPicker({ onPick }: { onPick: (id: string) => void }) {
  const { items, error } = useVideoList()
  if (error) return <p className="form-error">{error}</p>
  if (!items) return <p className="optional">Chargement…</p>
  const ready = items.filter(v => isReady(v.status))
  if (!ready.length) return <p className="optional">Aucune vidéo prête dans la bibliothèque.</p>
  return <ul className="bv-pick">{ready.map(v => <li key={v.videoId}><button type="button" className="chip" onClick={() => onPick(v.videoId)}><Film size={14} aria-hidden="true" /> {v.title} · {fmtLength(v.length)}</button></li>)}</ul>
}

function useVideoList() {
  const [items, setItems] = useState<BunnyVideo[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setError('')
    try {
      const all: BunnyVideo[] = []
      for (let page = 1; page <= 20; page++) {
        const r = await listVideos(page)
        all.push(...r.items)
        if (all.length >= r.total || r.items.length < r.perPage) break
      }
      setItems(all)
    } catch (e) { setError(adminVideoError(codeOf(e))); setItems([]) }
  }, [])
  useEffect(() => { void load() }, [load])
  return { items, error, reload: load }
}

// ---------- Admin section "Vidéos (Bunny)" ----------
export function VideosManager(_: { adminUid: string }) {
  const { items, error, reload } = useVideoList()
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const used = items?.reduce((s, v) => s + v.size, 0) ?? 0
  const remove = async (v: BunnyVideo) => {
    if (!window.confirm(`Supprimer définitivement « ${v.title} » de Bunny Stream ? Cette action est irréversible.`)) return
    setBusy(v.videoId); setActionError('')
    try { await deleteVideo(v.videoId); await reload() }
    catch (e) {
      const lessons = (e as { data?: { lessons?: string[] } }).data?.lessons
      setActionError(adminVideoError(codeOf(e)) + (lessons?.length ? ` (leçon : ${lessons.join(', ')})` : ''))
    } finally { setBusy('') }
  }
  return <div className="gallery-admin">
    <div className="gallery-admin-head">
      <div><h3>Vidéos (Bunny Stream)</h3><p className="field-hint">Vidéos des leçons, hébergées sur Bunny Stream. Elles ne sont lisibles que par les élèves inscrits, via un lien temporaire.</p></div>
      <div className="gallery-admin-actions">
        <UploadButton label="Importer une vidéo" defaultTitle="" onUploaded={() => void reload()} />
        <button type="button" className="chip" onClick={() => void reload()}><RefreshCw size={14} aria-hidden="true" /> Actualiser</button>
      </div>
    </div>
    {error && <GlassCard><p className="form-error" role="alert">{error}</p></GlassCard>}
    {actionError && <p className="form-error" role="alert">{actionError}</p>}
    {items && !error && <p className="field-hint">{items.length} vidéo{items.length > 1 ? 's' : ''} · espace utilisé : <strong>{fmtSize(used)}</strong> (environ {(used / 1024 ** 3 * 0.01).toFixed(2)} $ de stockage par mois, hors diffusion)</p>}
    {preview && <Preview videoId={preview} onClose={() => setPreview('')} />}
    {items === null ? <p className="optional">Chargement…</p> : items.length === 0 ? (!error && <GlassCard><p>Aucune vidéo pour le moment.</p></GlassCard>) :
      <ul className="fm-list">{items.map(v => <li key={v.videoId}>
        <GlassCard className="fm-row">
          <span className="fm-noimg"><Film size={20} aria-hidden="true" /></span>
          <div className="fm-info"><strong>{v.title || '(sans titre)'}</strong><small>{fmtLength(v.length)} · {fmtSize(v.size)}{v.resolutions && ` · ${v.resolutions}`}</small></div>
          <StatusPill v={v} />
          <div className="fm-actions">
            {isReady(v.status) && <button type="button" className="chip" onClick={() => setPreview(v.videoId)}><Eye size={14} aria-hidden="true" /> Aperçu</button>}
            <button type="button" className="chip chip-danger" disabled={busy === v.videoId} onClick={() => void remove(v)}><Trash2 size={14} aria-hidden="true" /> Supprimer</button>
          </div>
        </GlassCard>
      </li>)}</ul>}
    <p className="field-hint"><Replace size={12} aria-hidden="true" /> Pour remplacer la vidéo d’une leçon : Formations → Leçons et contenu → Modifier la leçon.</p>
  </div>
}
