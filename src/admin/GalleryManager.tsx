import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ImagePlus, RefreshCw, Trash2 } from 'lucide-react'
import { designGroups } from '../data/design'
import type { GalleryItem } from '../lib/gallery'
import { GlassCard } from '../components/ui'
import { addImage, deleteImage, replaceImage, swapOrder, updateCaption, useCategoryImages } from './galleryAdmin'

const errorText = (e: unknown) => {
  const m = (e as Error)?.message
  if (m === 'not-an-image') return 'Ce fichier n’est pas une image.'
  if (m === 'too-large') return 'Image trop lourde, même après compression. Essayez une image plus petite.'
  return 'Échec de l’opération. Vérifiez votre connexion et réessayez.'
}

export function GalleryManager() {
  const [category, setCategory] = useState(designGroups[0].id)
  const items = useCategoryImages(category)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const addInput = useRef<HTMLInputElement>(null)

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label); setError('')
    try { await action() } catch (e) { setError(errorText(e)) } finally { setBusy('') }
  }

  const onAdd = (files: FileList | null) => {
    if (!files?.length) return
    const base = Math.max(0, ...(items ?? []).map(i => i.order)) + 1
    void run(`Ajout de ${files.length} image(s)…`, async () => {
      for (const [i, file] of [...files].entries()) await addImage(category, file, '', base + i)
    })
    if (addInput.current) addInput.current.value = ''
  }

  return <div className="gallery-admin">
    <div className="chip-row filter-row" role="tablist" aria-label="Catégorie">
      {designGroups.map(g => <button key={g.id} type="button" role="tab" aria-selected={g.id === category} className={`chip ${g.id === category ? 'is-active' : ''}`} onClick={() => setCategory(g.id)}>{g.title}</button>)}
    </div>

    <GlassCard className="auth-card">
      <div className="gallery-admin-head">
        <div><h3>Réalisations : {designGroups.find(g => g.id === category)?.title}</h3>
          <p className="field-hint">Les images sont compressées automatiquement avant l’envoi. Formats : JPG, PNG, WebP.</p></div>
        <label className="button button-primary">
          <ImagePlus size={18} aria-hidden="true" /> Ajouter des images
          <input ref={addInput} type="file" accept="image/*" multiple hidden onChange={e => onAdd(e.currentTarget.files)} />
        </label>
      </div>
      {busy && <p className="form-success" role="status">{busy}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      {items === null ? <p className="optional">Chargement…</p>
        : items.length === 0 ? <p className="optional">Aucune image pour cette catégorie. Le site affiche des emplacements « Bientôt disponible ».</p>
        : <ul className="gallery-admin-list">{items.map((item, i) => <AdminImage key={item.id} item={item} first={i === 0} last={i === items.length - 1}
            onUp={() => run('Déplacement…', () => swapOrder(item, items[i - 1]))}
            onDown={() => run('Déplacement…', () => swapOrder(item, items[i + 1]))}
            onCaption={caption => run('Enregistrement…', () => updateCaption(item.id, caption))}
            onReplace={file => run('Remplacement…', () => replaceImage(item.id, file))}
            onDelete={() => { if (window.confirm('Supprimer cette image ?')) void run('Suppression…', () => deleteImage(item.id)) }}
            disabled={Boolean(busy)} />)}</ul>}
    </GlassCard>
  </div>
}

function AdminImage({ item, first, last, onUp, onDown, onCaption, onReplace, onDelete, disabled }: {
  item: GalleryItem; first: boolean; last: boolean; disabled: boolean
  onUp: () => void; onDown: () => void; onCaption: (c: string) => void; onReplace: (f: File) => void; onDelete: () => void
}) {
  const [caption, setCaption] = useState(item.caption)
  const replaceInput = useRef<HTMLInputElement>(null)
  return <li className="gallery-admin-item">
    <img src={item.thumb} alt={item.caption || 'Réalisation'} />
    <div className="gallery-admin-fields">
      <div className="field"><label htmlFor={`cap-${item.id}`}>Légende <span className="optional">(facultatif)</span></label>
        <div className="field-control"><input id={`cap-${item.id}`} maxLength={140} value={caption} onChange={e => setCaption(e.currentTarget.value)}
          onBlur={() => { if (caption !== item.caption) onCaption(caption) }} placeholder="Ex. Logo pour Boulangerie Soleil" /></div></div>
      <div className="gallery-admin-actions">
        <button type="button" className="chip" onClick={onUp} disabled={disabled || first} aria-label="Monter"><ArrowUp size={14} /></button>
        <button type="button" className="chip" onClick={onDown} disabled={disabled || last} aria-label="Descendre"><ArrowDown size={14} /></button>
        <button type="button" className="chip" onClick={() => replaceInput.current?.click()} disabled={disabled}><RefreshCw size={14} aria-hidden="true" /> Remplacer</button>
        <input ref={replaceInput} type="file" accept="image/*" hidden onChange={e => { const f = e.currentTarget.files?.[0]; if (f) onReplace(f); e.currentTarget.value = '' }} />
        <button type="button" className="chip chip-danger" onClick={onDelete} disabled={disabled}><Trash2 size={14} aria-hidden="true" /> Supprimer</button>
      </div>
    </div>
  </li>
}
