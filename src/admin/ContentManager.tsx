import { useEffect, useState } from 'react'
import { collection, getCountFromServer, onSnapshot } from 'firebase/firestore'
import { ArrowLeft, ImagePlus, ListVideo } from 'lucide-react'
import { db } from '../lib/firebase'
import { toFormation } from '../lib/formations'
import type { Formation } from '../lib/formations'
import { GlassCard } from '../components/ui'
import { LessonsEditor } from './FormationsManager'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }

// Admin shortcut: pick a formation and manage its lessons (videos, text, documents) directly.
export function ContentManager() {
  const [items, setItems] = useState<Formation[] | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [open, setOpen] = useState<Formation | null>(null)

  useEffect(() => onSnapshot(collection(fs(), 'formations'),
    snap => setItems(snap.docs.map(d => toFormation(d.id, d.data())).sort((a, b) => a.order - b.order)), () => setItems([])), [])

  // Lesson count per formation (cheap aggregate query, refreshed when coming back to the list).
  useEffect(() => {
    if (!items || open) return
    let active = true
    Promise.all(items.map(f => getCountFromServer(collection(fs(), 'formationContent', f.id, 'lessons')).then(s => [f.id, s.data().count] as const).catch(() => [f.id, 0] as const)))
      .then(pairs => { if (active) setCounts(Object.fromEntries(pairs)) })
    return () => { active = false }
  }, [items, open])

  if (open) return <div className="gallery-admin">
    <button type="button" className="back-link fm-back" onClick={() => setOpen(null)}><ArrowLeft size={16} aria-hidden="true" /> Toutes les formations</button>
    <h3 className="fm-title">Contenu : {open.title}</h3>
    <LessonsEditor formationId={open.id} />
  </div>

  return <div className="gallery-admin">
    <div><h3>Contenu des formations</h3><p className="field-hint">Choisissez une formation pour ajouter ses leçons : vidéos, textes et documents (PDF, liens Google Drive…). Seuls les élèves inscrits y ont accès.</p></div>
    {items === null ? <p className="optional">Chargement…</p> : items.length === 0 ? <GlassCard><p>Aucune formation. Créez-en une dans l’onglet « Formations ».</p></GlassCard> :
      <ul className="fm-list">{items.map(f => <li key={f.id}><GlassCard className="fm-row">
        {f.thumb ? <img src={f.thumb} alt="" /> : <span className="fm-noimg"><ImagePlus size={20} aria-hidden="true" /></span>}
        <div className="fm-info"><strong>{f.title || '(sans titre)'}</strong><small>{counts[f.id] === undefined ? '…' : `${counts[f.id]} leçon${counts[f.id] > 1 ? 's' : ''}`} · {f.published ? 'Publiée' : 'Brouillon'}</small></div>
        <button type="button" className="button button-primary admin-small" onClick={() => setOpen(f)}><ListVideo size={15} aria-hidden="true" /> {counts[f.id] ? 'Gérer le contenu' : 'Ajouter du contenu'}</button>
      </GlassCard></li>)}</ul>}
  </div>
}
