import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Crop as CropIcon, Link2, RotateCcw, Save, Upload, X, ZoomIn } from 'lucide-react'
import { MEDIA_FOLDERS, folderLabels } from '../lib/media'
import type { MediaFolder } from '../lib/media'
import { ACCEPT, ImageError, centerCrop, checkFile, dataUrlToBlob, decode, encodeMedia, fetchImageUrl, fullCrop, imageErrorText } from './imagePipeline'
import type { Crop } from './imagePipeline'
import { createMedia, loadMediaSrc, replaceMediaImage, updateMediaMeta } from './mediaAdmin'
import type { MediaItem } from './mediaAdmin'

export type Aspect = '16:9' | '4:3' | '1:1' | 'original'
const ASPECTS: { id: Aspect; label: string; value: number | null }[] = [
  { id: '16:9', label: '16:9', value: 16 / 9 }, { id: '4:3', label: '4:3', value: 4 / 3 }, { id: '1:1', label: 'Carré', value: 1 }, { id: 'original', label: 'Original', value: null },
]
const aspectValue = (a: Aspect) => ASPECTS.find(x => x.id === a)?.value ?? null

type Source = { bitmap: ImageBitmap; preview: string; source: 'upload' | 'url'; sourceUrl: string; isNew: boolean }
type Progress = { pct: number; text: string } | null

// Create a library image (item undefined) or edit one: text, ALT, folder, crop, replace the picture.
export function ImageEditor({ item, adminUid, folder = 'media', aspect: initialAspect = '16:9', title, onSaved, onClose }: {
  item?: MediaItem; adminUid: string; folder?: MediaFolder; aspect?: Aspect; title?: string
  onSaved: (id: string) => void; onClose: () => void
}) {
  const [meta, setMeta] = useState({ name: item?.name ?? '', alt: item?.alt ?? '', folder: item?.folder ?? folder })
  const [src, setSrc] = useState<Source | null>(null)
  const [aspect, setAspect] = useState<Aspect>(item ? 'original' : initialAspect)
  const [crop, setCrop] = useState<{ zoom: number; cx: number; cy: number }>({ zoom: 1, cx: 0.5, cy: 0.5 })
  const [cropping, setCropping] = useState(!item)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<Progress>(null)
  const [done, setDone] = useState('')
  const busy = progress !== null && progress.pct < 100
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [onClose, busy])
  useEffect(() => () => { if (src) { src.bitmap.close(); URL.revokeObjectURL(src.preview) } }, [src])

  // Existing image: load the published version (for the preview and a re-crop).
  useEffect(() => {
    if (!item) return
    let alive = true
    void loadMediaSrc(item.id).then(dataUrlToBlob).then(async blob => {
      const bitmap = await decode(blob)
      if (!alive) { bitmap.close(); return }
      setSrc({ bitmap, preview: URL.createObjectURL(blob), source: item.source, sourceUrl: item.sourceUrl, isNew: false })
    }).catch(() => setError('Image introuvable. Remplacez-la par une nouvelle image.'))
    return () => { alive = false }
  }, [item])

  const loadBlob = async (blob: Blob, source: 'upload' | 'url', sourceUrl: string, name: string) => {
    const bitmap = await decode(blob)
    setSrc({ bitmap, preview: URL.createObjectURL(blob), source, sourceUrl, isNew: true })
    setCrop({ zoom: 1, cx: 0.5, cy: 0.5 }); setCropping(true)
    if (aspect === 'original' && item) setAspect(initialAspect)
    setMeta(m => ({ ...m, name: m.name || name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').slice(0, 80) }))
  }
  const fail = (e: unknown) => { setProgress(null); setError(e instanceof ImageError ? imageErrorText[e.code] : 'Erreur inattendue. Réessayez.') }

  const pickFile = async (file: File | undefined) => {
    if (!file) return
    setError(''); setDone(''); setProgress({ pct: 15, text: 'Vérification du fichier…' })
    try { await loadBlob(await checkFile(file), 'upload', '', file.name); setProgress(null) } catch (e) { fail(e) }
  }
  const pickUrl = async () => {
    setError(''); setDone(''); setProgress({ pct: 15, text: 'Téléchargement de l’image…' })
    try { const { blob, url: clean } = await fetchImageUrl(url); await loadBlob(blob, 'url', clean, new URL(clean).pathname.split('/').pop() || 'image'); setProgress(null) } catch (e) { fail(e) }
  }

  const cropRect = (): Crop | null => {
    if (!src) return null
    const a = aspectValue(aspect)
    if (!a) return fullCrop(src.bitmap)
    const base = centerCrop(src.bitmap, a)
    const w = base.w / crop.zoom, h = base.h / crop.zoom
    const W = src.bitmap.width, H = src.bitmap.height
    const x = Math.min(Math.max(crop.cx * W - w / 2, 0), W - w), y = Math.min(Math.max(crop.cy * H - h / 2, 0), H - h)
    return { x, y, w, h }
  }

  const save = async () => {
    setError(''); setDone('')
    if (meta.alt.trim().length < 3) { setError('Ajoutez un texte alternatif (ALT) qui décrit l’image : il est lu par les malvoyants et par Google.'); return }
    const imageChanged = Boolean(src && (src.isNew || cropping))
    if (!item && !src) { setError('Choisissez d’abord une image.'); return }
    try {
      let id = item?.id ?? ''
      if (imageChanged && src) {
        setProgress({ pct: 40, text: 'Compression en WebP…' })
        await new Promise(r => setTimeout(r, 30)) // let the bar paint before the heavy work
        const { full, thumb } = encodeMedia(src.bitmap, cropRect()!)
        setProgress({ pct: 75, text: `Enregistrement (${Math.round(full.bytes / 1024)} Ko)…` })
        const image = { full, thumb, source: src.source, sourceUrl: src.sourceUrl }
        if (item) await replaceMediaImage(item.id, meta, image, adminUid)
        else id = await createMedia(meta, image, adminUid)
      } else if (item) {
        setProgress({ pct: 70, text: 'Enregistrement…' })
        await updateMediaMeta(item.id, meta, adminUid)
      }
      setProgress({ pct: 100, text: 'Terminé' })
      setDone(item ? 'Modifications publiées sur le site.' : 'Image ajoutée à la bibliothèque.')
      onSaved(id)
    } catch (e) {
      setProgress(null)
      const code = (e as { code?: string }).code
      setError(e instanceof ImageError ? imageErrorText[e.code]
        : code === 'permission-denied' ? 'Accès refusé : seul un administrateur peut modifier les images.'
        : 'Échec de l’enregistrement. Vérifiez votre connexion.')
    }
  }

  const rect = cropRect()
  return <div className="img-dialog" role="dialog" aria-modal="true" aria-label={title ?? (item ? 'Modifier l’image' : 'Ajouter une image')} onClick={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
    <div className="img-dialog-box">
      <div className="img-dialog-head"><strong>{title ?? (item ? 'Modifier l’image' : 'Ajouter une image')}</strong>
        <button ref={closeRef} type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Fermer"><X size={18} /></button></div>
      <div className="img-dialog-body">
        {(!src || !item || src.isNew) && <div className="img-source">
          <label className="button button-ghost img-pick"><Upload size={16} aria-hidden="true" /> {src ? 'Choisir un autre fichier' : 'Importer depuis l’appareil'}
            <input type="file" accept={ACCEPT} className="sr-only" disabled={busy} onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void pickFile(f) }} /></label>
          <form className="img-url" onSubmit={e => { e.preventDefault(); void pickUrl() }}>
            <div className="field-control"><span className="field-icon"><Link2 size={16} aria-hidden="true" /></span><input type="url" inputMode="url" placeholder="ou collez un lien https://…" value={url} onChange={e => setUrl(e.currentTarget.value)} aria-label="Lien HTTPS de l’image" /></div>
            <button type="submit" className="button button-ghost admin-small" disabled={busy || !url.trim()}>Charger</button>
          </form>
          <p className="field-hint">JPG, PNG, WebP ou GIF, 5 Mo au maximum. L’image est convertie en WebP et compressée (moins de 200 Ko) avant d’être publiée.</p>
        </div>}

        {src && <>
          {item && !src.isNew && <div className="img-actions-row">
            <button type="button" className={'chip' + (cropping ? ' is-active' : '')} onClick={() => { setCropping(!cropping); if (!cropping) { setAspect(initialAspect); setCrop({ zoom: 1, cx: 0.5, cy: 0.5 }) } else setAspect('original') }}><CropIcon size={14} aria-hidden="true" /> {cropping ? 'Annuler le recadrage' : 'Recadrer'}</button>
            <label className="chip"><Upload size={14} aria-hidden="true" /> Remplacer<input type="file" accept={ACCEPT} className="sr-only" disabled={busy} onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void pickFile(f) }} /></label>
          </div>}
          {cropping ? <>
            <div className="chip-row img-aspects" role="group" aria-label="Format">{ASPECTS.map(a => <button key={a.id} type="button" className={'chip' + (aspect === a.id ? ' is-active' : '')} aria-pressed={aspect === a.id} onClick={() => { setAspect(a.id); setCrop({ zoom: 1, cx: 0.5, cy: 0.5 }) }}>{a.label}</button>)}</div>
            <Cropper src={src} aspect={aspectValue(aspect)} crop={crop} setCrop={setCrop} rect={rect} />
            {aspectValue(aspect) && <label className="img-zoom"><ZoomIn size={16} aria-hidden="true" /><span className="sr-only">Zoom</span>
              <input type="range" min={1} max={4} step={0.01} value={crop.zoom} onChange={e => { const zoom = Number(e.currentTarget.value); setCrop(c => ({ ...c, zoom })) }} />
              <button type="button" className="icon-button" aria-label="Réinitialiser le cadrage" onClick={() => setCrop({ zoom: 1, cx: 0.5, cy: 0.5 })}><RotateCcw size={15} /></button></label>}
            <p className="field-hint">Aperçu : c’est exactement la partie qui sera publiée. Faites glisser l’image pour la déplacer.</p>
          </> : <img className="img-preview" src={src.preview} alt="" />}
        </>}
        {item && !src && !error && <p className="optional">Chargement de l’image…</p>}

        <div className="img-fields">
          <div className="field"><label htmlFor="img-alt">Texte alternatif (ALT)</label>
            <div className="field-control"><input id="img-alt" value={meta.alt} maxLength={160} placeholder="Ex. Client qui paie avec son téléphone" onChange={e => { const alt = e.currentTarget.value; setMeta(m => ({ ...m, alt })) }} /></div>
            <p className="field-hint">Décrivez ce que montre l’image en une phrase.</p></div>
          <div className="fm-row2">
            <div className="field"><label htmlFor="img-name">Nom <span className="optional">(pour la recherche)</span></label>
              <div className="field-control"><input id="img-name" value={meta.name} maxLength={80} onChange={e => { const name = e.currentTarget.value; setMeta(m => ({ ...m, name })) }} /></div></div>
            <div className="field"><label htmlFor="img-folder">Dossier</label>
              <div className="field-control"><select id="img-folder" className="fm-select" value={meta.folder} onChange={e => { const f = e.currentTarget.value as MediaFolder; setMeta(m => ({ ...m, folder: f })) }}>
                {MEDIA_FOLDERS.map(f => <option key={f} value={f}>{folderLabels[f]}</option>)}</select></div></div>
          </div>
        </div>

        {progress && <div className="img-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.pct} aria-label={progress.text}>
          <div className="img-progress-bar" style={{ width: `${progress.pct}%` }} /><span>{progress.text}</span></div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {done && <p className="form-success" role="status">{done}</p>}
      </div>
      <div className="img-dialog-foot">
        <button type="button" className="button button-ghost" onClick={onClose} disabled={busy}>{done ? 'Fermer' : 'Annuler'}</button>
        <button type="button" className="button button-primary" onClick={() => void save()} disabled={busy || (!src && !item) || Boolean(done)}><Save size={16} aria-hidden="true" /> Enregistrer et publier</button>
      </div>
    </div>
  </div>
}

// Crop frame: the image is moved under a fixed frame (drag) and zoomed (slider). Percentages keep
// it right at any width, so the frame shows exactly what will be published.
function Cropper({ src, aspect, crop, setCrop, rect }: {
  src: Source; aspect: number | null; crop: { zoom: number; cx: number; cy: number }
  setCrop: (f: (c: { zoom: number; cx: number; cy: number }) => { zoom: number; cx: number; cy: number }) => void; rect: Crop | null
}) {
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; scale: number } | null>(null)
  const W = src.bitmap.width, H = src.bitmap.height
  if (!rect) return null
  const ratio = aspect ?? W / H
  const onDown = (e: ReactPointerEvent) => {
    if (!aspect || !frame.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy, scale: frame.current.getBoundingClientRect().width / rect.w }
  }
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const half = { w: rect.w / 2 / W, h: rect.h / 2 / H }
    const cx = Math.min(Math.max(d.cx - (e.clientX - d.x) / d.scale / W, half.w), 1 - half.w)
    const cy = Math.min(Math.max(d.cy - (e.clientY - d.y) / d.scale / H, half.h), 1 - half.h)
    setCrop(c => ({ ...c, cx, cy }))
  }
  return <div ref={frame} className={'img-crop' + (aspect ? ' is-draggable' : '')} style={{ aspectRatio: String(ratio) }}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
    <img src={src.preview} alt="" draggable={false} style={{
      left: `${-rect.x / rect.w * 100}%`, top: `${-rect.y / rect.h * 100}%`, width: `${W / rect.w * 100}%`, height: `${H / rect.h * 100}%`,
    }} />
  </div>
}
