import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ImagePlus, Pencil, Search, Trash2, X } from 'lucide-react'
import { MEDIA_FOLDERS, folderLabels } from '../lib/media'
import type { MediaFolder } from '../lib/media'
import { deleteMedia, useMediaList } from './mediaAdmin'
import type { MediaItem } from './mediaAdmin'
import { ImageEditor } from './ImageEditor'
import type { Aspect } from './ImageEditor'

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} Ko`

// Library grid: search, filter by folder, add, edit (ALT, crop, replace), delete.
// With onPick it is used as a picker: a click on an image chooses it.
export function MediaLibrary({ adminUid, folder, aspect, onPick, pickLabel = 'Choisir' }: {
  adminUid: string; folder?: MediaFolder; aspect?: Aspect; onPick?: (id: string) => void; pickLabel?: string
}) {
  const items = useMediaList()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<MediaFolder | 'all'>('all')
  const [editing, setEditing] = useState<MediaItem | 'new' | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busyId, setBusyId] = useState('')

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (items ?? []).filter(i => (filter === 'all' || i.folder === filter) && (!q || `${i.name} ${i.alt}`.toLowerCase().includes(q)))
  }, [items, search, filter])

  const remove = async (item: MediaItem) => {
    if (!window.confirm(`Supprimer définitivement l’image « ${item.name} » ?`)) return
    setBusyId(item.id); setMessage(null)
    try { await deleteMedia(item.id); setMessage({ ok: true, text: 'Image supprimée.' }) }
    catch (e) {
      const usage = (e as { usage?: string[] }).usage
      setMessage({ ok: false, text: usage ? `Image encore utilisée — ${usage.join(', ')}. Remplacez-la à ces endroits avant de la supprimer.` : 'Échec de la suppression.' })
    } finally { setBusyId('') }
  }

  return <div className="media-lib">
    <div className="media-toolbar">
      <div className="field-control media-search"><span className="field-icon"><Search size={16} aria-hidden="true" /></span><input type="search" placeholder="Rechercher (nom, texte ALT)" value={search} onChange={e => setSearch(e.currentTarget.value)} aria-label="Rechercher une image" /></div>
      <button type="button" className="button button-primary admin-small" onClick={() => setEditing('new')}><ImagePlus size={16} aria-hidden="true" /> Ajouter une image</button>
    </div>
    <div className="chip-row media-filters" role="group" aria-label="Filtrer par dossier">
      {(['all', ...MEDIA_FOLDERS] as const).map(f => <button key={f} type="button" className={'chip' + (filter === f ? ' is-active' : '')} aria-pressed={filter === f} onClick={() => setFilter(f)}>
        {f === 'all' ? 'Toutes' : folderLabels[f]}{items && <span className="media-count">{f === 'all' ? items.length : items.filter(i => i.folder === f).length}</span>}</button>)}
    </div>
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role="status">{message.text}</p>}
    {items === null ? <p className="optional">Chargement…</p>
      : shown.length === 0 ? <p className="optional media-empty">{items.length ? 'Aucune image ne correspond.' : 'La bibliothèque est vide. Ajoutez votre première image.'}</p>
      : <ul className="media-grid">{shown.map(item => <li key={item.id} className="media-card">
        <button type="button" className="media-thumb" onClick={() => onPick ? onPick(item.id) : setEditing(item)} aria-label={onPick ? `${pickLabel} « ${item.name} »` : `Modifier « ${item.name} »`}>
          <img src={item.thumb} alt={item.alt} loading="lazy" decoding="async" />
          {onPick && <span className="media-pick"><Check size={16} aria-hidden="true" /> {pickLabel}</span>}
        </button>
        <div className="media-info">
          <strong title={item.name}>{item.name}</strong>
          <small>{folderLabels[item.folder]} · {item.width}×{item.height} · {kb(item.bytes)}</small>
          {!item.alt && <small className="media-warn"><AlertTriangle size={12} aria-hidden="true" /> Texte ALT manquant</small>}
        </div>
        <div className="media-actions">
          <button type="button" className="chip" onClick={() => setEditing(item)}><Pencil size={13} aria-hidden="true" /> Modifier</button>
          {!onPick && <button type="button" className="chip chip-danger" disabled={busyId === item.id} onClick={() => void remove(item)} aria-label={`Supprimer « ${item.name} »`}><Trash2 size={13} aria-hidden="true" /></button>}
        </div>
      </li>)}</ul>}
    {editing && <ImageEditor adminUid={adminUid} item={editing === 'new' ? undefined : editing} folder={folder} aspect={aspect}
      onSaved={id => { if (editing === 'new' && onPick && id) { setEditing(null); onPick(id) } }} onClose={() => setEditing(null)} />}
  </div>
}

// Modal picker: choose an image of the library or add a new one, for a place of the site.
export function MediaPicker({ adminUid, title, folder, aspect, onPick, onClose }: {
  adminUid: string; title: string; folder: MediaFolder; aspect: Aspect; onPick: (id: string) => void; onClose: () => void
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = overflow }
  }, [])
  return <div className="img-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="img-dialog-box is-wide">
      <div className="img-dialog-head"><strong>{title}</strong>
        <button ref={closeRef} type="button" className="icon-button" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>
      <div className="img-dialog-body">
        <MediaLibrary adminUid={adminUid} folder={folder} aspect={aspect} onPick={onPick} pickLabel="Utiliser" />
      </div>
    </div>
  </div>
}
