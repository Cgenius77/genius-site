import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { toEmbedUrl } from '../lib/formations'
import type { FaqItem, Formation, Review } from '../lib/formations'

type Draft = Omit<Formation, 'id'>
type Setter = <K extends keyof Draft>(key: K, value: Draft[K]) => void

// "Page de présentation" fields of a formation. Every field is optional: on the site, an empty
// field hides its section. Saved together with the rest of the form ("Enregistrer").
export function PresentationFields({ draft, set }: { draft: Draft; set: Setter }) {
  const embed = draft.previewVideoUrl ? toEmbedUrl(draft.previewVideoUrl) : ''
  return <GlassCard className="auth-card">
    <h3>Page de présentation</h3>
    <p className="field-hint">Tout est facultatif : une section vide n’apparaît pas sur le site.</p>

    <div className="field"><label htmlFor="fp-video">Vidéo de présentation gratuite <span className="optional">(lien YouTube ou Vimeo public)</span></label>
      <div className="field-control"><input id="fp-video" value={draft.previewVideoUrl} placeholder="https://youtu.be/…" onChange={e => set('previewVideoUrl', e.currentTarget.value)} /></div>
      {draft.previewVideoUrl && !embed && <p className="field-error">Lien non reconnu : utilisez un lien YouTube ou Vimeo.</p>}
      <p className="field-hint">Visible par tous les visiteurs. N’utilisez jamais la vidéo d’une leçon payante.</p></div>

    <LinesField id="fp-skills" label="Compétences acquises" hint="une par ligne" value={draft.skills} onChange={v => set('skills', v)} placeholder={'Création de logo\nMise en page'} />
    <div className="fm-row2">
      <TextField id="fp-audience" label="Pour qui ? (public cible)" value={draft.audience} onChange={v => set('audience', v)} placeholder="Débutants, entrepreneurs, étudiants…" />
      <TextField id="fp-prereq" label="Prérequis" value={draft.prerequisites} onChange={v => set('prerequisites', v)} placeholder="Un téléphone ou un ordinateur et Internet" />
    </div>

    <fieldset className="pay-fieldset">
      <legend>Formateur</legend>
      <div className="fm-row2">
        <div className="field"><label htmlFor="fp-iname">Nom</label><div className="field-control"><input id="fp-iname" maxLength={80} value={draft.instructor.name} onChange={e => set('instructor', { ...draft.instructor, name: e.currentTarget.value })} /></div></div>
        <div className="field"><label htmlFor="fp-ititle">Titre ou spécialité</label><div className="field-control"><input id="fp-ititle" maxLength={100} value={draft.instructor.title} onChange={e => set('instructor', { ...draft.instructor, title: e.currentTarget.value })} /></div></div>
      </div>
      <TextField id="fp-ibio" label="Présentation" value={draft.instructor.bio} onChange={v => set('instructor', { ...draft.instructor, bio: v })} rows={3} />
    </fieldset>

    <LinesField id="fp-resources" label="Ressources incluses" hint="une par ligne" value={draft.resources} onChange={v => set('resources', v)} placeholder={'Guide PDF\nModèles à télécharger'} />
    <TextField id="fp-cert" label="Informations sur le certificat" value={draft.certificateInfo} onChange={v => set('certificateInfo', v)} placeholder="Ex. Délivré après avoir terminé toutes les leçons." rows={2} />

    <FaqEditor items={draft.faq} onChange={v => set('faq', v)} />
    <ReviewsEditor items={draft.reviews} onChange={v => set('reviews', v)} />
  </GlassCard>
}

function TextField({ id, label, value, onChange, placeholder, rows = 2 }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return <div className="field"><label htmlFor={id}>{label}</label>
    <textarea id={id} className="fm-textarea" rows={rows} maxLength={1500} value={value} placeholder={placeholder} onChange={e => onChange(e.currentTarget.value)} /></div>
}

// Keeps the raw text while typing (so new lines are not swallowed), stores the cleaned list.
function LinesField({ id, label, hint, value, onChange, placeholder }: { id: string; label: string; hint: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join('\n'))
  return <div className="field"><label htmlFor={id}>{label} <span className="optional">({hint})</span></label>
    <textarea id={id} className="fm-textarea" rows={3} value={text} placeholder={placeholder}
      onChange={e => { const t = e.currentTarget.value; setText(t); onChange(t.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20)) }} /></div>
}

function move<T>(list: T[], i: number, d: number) { const next = [...list]; const [x] = next.splice(i, 1); next.splice(i + d, 0, x); return next }

function FaqEditor({ items, onChange }: { items: FaqItem[]; onChange: (v: FaqItem[]) => void }) {
  const update = (i: number, patch: Partial<FaqItem>) => onChange(items.map((x, j) => j === i ? { ...x, ...patch } : x))
  return <fieldset className="pay-fieldset">
    <legend>Questions fréquentes</legend>
    {items.map((item, i) => <div key={i} className="fp-row">
      <div className="field"><label htmlFor={`fp-q${i}`}>Question {i + 1}</label><div className="field-control"><input id={`fp-q${i}`} maxLength={200} value={item.q} onChange={e => update(i, { q: e.currentTarget.value })} /></div></div>
      <div className="field"><label htmlFor={`fp-a${i}`}>Réponse</label><textarea id={`fp-a${i}`} className="fm-textarea" rows={2} maxLength={1000} value={item.a} onChange={e => update(i, { a: e.currentTarget.value })} /></div>
      <RowActions i={i} n={items.length} onMove={d => onChange(move(items, i, d))} onRemove={() => onChange(items.filter((_, j) => j !== i))} />
    </div>)}
    {items.length < 15 && <button type="button" className="chip" onClick={() => onChange([...items, { q: '', a: '' }])}><Plus size={14} aria-hidden="true" /> Ajouter une question</button>}
    <p className="field-hint">Une question sans réponse n’est pas affichée.</p>
  </fieldset>
}

function ReviewsEditor({ items, onChange }: { items: Review[]; onChange: (v: Review[]) => void }) {
  const update = (i: number, patch: Partial<Review>) => onChange(items.map((x, j) => j === i ? { ...x, ...patch } : x))
  return <fieldset className="pay-fieldset">
    <legend>Avis des étudiants</legend>
    <p className="field-hint">Ajoutez uniquement de vrais avis reçus d’étudiants de cette formation (WhatsApp, message…), avec leur accord.</p>
    {items.map((item, i) => <div key={i} className="fp-row">
      <div className="fm-row2">
        <div className="field"><label htmlFor={`fp-rn${i}`}>Prénom de l’étudiant</label><div className="field-control"><input id={`fp-rn${i}`} maxLength={60} value={item.name} onChange={e => update(i, { name: e.currentTarget.value })} /></div></div>
        <div className="field"><label htmlFor={`fp-rr${i}`}>Note</label><div className="field-control"><select id={`fp-rr${i}`} className="fm-select" value={item.rating} onChange={e => update(i, { rating: Number(e.currentTarget.value) })}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></div></div>
      </div>
      <div className="field"><label htmlFor={`fp-rt${i}`}>Avis</label><textarea id={`fp-rt${i}`} className="fm-textarea" rows={2} maxLength={600} value={item.text} onChange={e => update(i, { text: e.currentTarget.value })} /></div>
      <RowActions i={i} n={items.length} onMove={d => onChange(move(items, i, d))} onRemove={() => onChange(items.filter((_, j) => j !== i))} />
    </div>)}
    {items.length < 20 && <button type="button" className="chip" onClick={() => onChange([...items, { name: '', text: '', rating: 5 }])}><Plus size={14} aria-hidden="true" /> Ajouter un avis</button>}
  </fieldset>
}

function RowActions({ i, n, onMove, onRemove }: { i: number; n: number; onMove: (d: number) => void; onRemove: () => void }) {
  return <div className="gallery-admin-actions">
    <button type="button" className="chip" disabled={i === 0} onClick={() => onMove(-1)} aria-label="Monter"><ArrowUp size={14} /></button>
    <button type="button" className="chip" disabled={i === n - 1} onClick={() => onMove(1)} aria-label="Descendre"><ArrowDown size={14} /></button>
    <button type="button" className="chip chip-danger" onClick={() => { if (window.confirm('Supprimer cet élément ?')) onRemove() }}><Trash2 size={14} aria-hidden="true" /> Supprimer</button>
  </div>
}
