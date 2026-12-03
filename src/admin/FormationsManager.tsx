import { useEffect, useRef, useState } from 'react'
import { collection, deleteDoc, doc, getDocs, onSnapshot, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore'
import { ArrowDown, ArrowLeft, ArrowUp, Eye, EyeOff, ImagePlus, ListVideo, Pencil, Percent, Plus, Save, Trash2, Video } from 'lucide-react'
import { db } from '../lib/firebase'
import { discountPercent, effectivePrice, formatPrice, isPromoActive, toEmbedUrl, toFormation } from '../lib/formations'
import type { Formation, Lesson } from '../lib/formations'
import { GlassCard } from '../components/ui'
import { prepareImage } from './galleryAdmin'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

type Draft = Omit<Formation, 'id'>
const emptyDraft = (order: number): Draft => ({ title: '', short: '', description: '', learn: [], duration: '', level: '', format: '', price: null, currency: 'HTG', thumb: '', hasCover: false, published: false, order, promoPrice: null, promoLabel: '', promoEnds: null, lifetimeAccess: false, certificate: false, mentoring: false, perks: [] })

function useAllFormations() {
  const [items, setItems] = useState<Formation[] | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(collection(db, 'formations'), snap => setItems(snap.docs.map(d => toFormation(d.id, d.data())).sort((a, b) => a.order - b.order)), () => setItems([]))
  }, [])
  return items
}

export function FormationsManager() {
  const items = useAllFormations()
  const [editing, setEditing] = useState<{ id: string | null; tab: 'info' | 'content' } | null>(null)
  if (editing) {
    const current = editing.id ? items?.find(f => f.id === editing.id) : undefined
    if (editing.id && !current) return <p className="optional">Chargement…</p>
    return <FormationEditor key={editing.id ?? 'new'} formation={current} nextOrder={(items?.length ?? 0) + 1} initialTab={editing.tab}
      onClose={() => setEditing(null)} onCreated={id => setEditing({ id, tab: 'info' })} />
  }
  return <div className="gallery-admin">
    <div className="gallery-admin-head">
      <div><h3>Formations</h3><p className="field-hint">Créez et modifiez vos formations, leur fiche (image), leur prix et leur contenu (leçons et vidéos).</p></div>
      <button type="button" className="button button-primary" onClick={() => setEditing({ id: null, tab: 'info' })}><Plus size={18} aria-hidden="true" /> Nouvelle formation</button>
    </div>
    {items === null ? <p className="optional">Chargement…</p> : items.length === 0 ? <GlassCard><p>Aucune formation.</p></GlassCard> :
      <ul className="fm-list">{items.map(f => <li key={f.id}>
        <GlassCard className="fm-row">
          {f.thumb ? <img src={f.thumb} alt="" /> : <span className="fm-noimg"><ImagePlus size={20} aria-hidden="true" /></span>}
          <div className="fm-info"><strong>{f.title || '(sans titre)'}</strong><small>{formatPrice(effectivePrice(f), f.currency)}{isPromoActive(f) && <span className="fm-promo">−{discountPercent(f)} %</span>} · {f.published ? 'Publiée' : 'Brouillon'}</small></div>
          <span className={`status ${f.published ? 'status-paid' : 'status-pending'}`}>{f.published ? 'En ligne' : 'Masquée'}</span>
          <div className="fm-actions">
            <button type="button" className="chip" onClick={() => setEditing({ id: f.id, tab: 'info' })}><Pencil size={14} aria-hidden="true" /> Modifier</button>
            <button type="button" className="chip" onClick={() => setEditing({ id: f.id, tab: 'content' })}><ListVideo size={14} aria-hidden="true" /> Leçons et contenu</button>
          </div>
        </GlassCard>
      </li>)}</ul>}
  </div>
}

function FormationEditor({ formation, nextOrder, initialTab, onClose, onCreated }: { formation?: Formation; nextOrder: number; initialTab: 'info' | 'content'; onClose: () => void; onCreated: (id: string) => void }) {
  const [tab, setTab] = useState(formation ? initialTab : 'info')
  return <div className="gallery-admin">
    <button type="button" className="back-link fm-back" onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /> Toutes les formations</button>
    <h3 className="fm-title">{formation ? formation.title || 'Formation' : 'Nouvelle formation'}</h3>
    {formation && <div className="tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'info'} className="tab" onClick={() => setTab('info')}>Informations et fiche</button>
      <button role="tab" aria-selected={tab === 'content'} className="tab" onClick={() => setTab('content')}>Leçons et contenu</button>
    </div>}
    {tab === 'info' ? <InfoForm formation={formation} nextOrder={nextOrder} onCreated={onCreated} onDeleted={onClose} /> : formation && <LessonsEditor formationId={formation.id} />}
  </div>
}

function InfoForm({ formation, nextOrder, onCreated, onDeleted }: { formation?: Formation; nextOrder: number; onCreated: (id: string) => void; onDeleted: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => { if (!formation) return emptyDraft(nextOrder); const { id: _id, ...rest } = formation; return rest })
  const [learnText, setLearnText] = useState((formation?.learn ?? []).join('\n'))
  const [perksText, setPerksText] = useState((formation?.perks ?? []).join('\n'))
  const [priceText, setPriceText] = useState(formation?.price === null || formation?.price === undefined ? '' : String(formation.price))
  const [promoText, setPromoText] = useState(formation?.promoPrice == null ? '' : String(formation.promoPrice))
  const [promoEndText, setPromoEndText] = useState(formation?.promoEnds ? new Date(formation.promoEnds).toISOString().slice(0, 10) : '')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [pendingPreview, setPendingPreview] = useState('')
  useEffect(() => () => { if (pendingPreview) URL.revokeObjectURL(pendingPreview) }, [pendingPreview])
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; text?: string }>({ kind: 'idle' })
  const fileInput = useRef<HTMLInputElement>(null)
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(d => ({ ...d, [key]: value }))

  const save = async () => {
    if (draft.title.trim().length < 3) { setState({ kind: 'error', text: 'Le titre est obligatoire.' }); return }
    const price = priceText.trim() === '' ? null : Number(priceText)
    if (price !== null && (!Number.isFinite(price) || price < 0)) { setState({ kind: 'error', text: 'Prix invalide.' }); return }
    const promoPrice = promoText.trim() === '' ? null : Number(promoText)
    if (promoPrice !== null && (!Number.isFinite(promoPrice) || promoPrice < 0 || price === null || promoPrice >= price)) { setState({ kind: 'error', text: 'Le prix spécial doit être inférieur au prix normal.' }); return }
    // Firestore Timestamp so firestore.rules can compare the end date with the server time.
    const promoEnds = promoPrice !== null && promoEndText ? Timestamp.fromDate(new Date(`${promoEndText}T23:59:59`)) : null
    const data = { ...draft, title: draft.title.trim(), short: draft.short.trim(), description: draft.description.trim(), price, learn: learnText.split('\n').map(s => s.trim()).filter(Boolean), perks: perksText.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 12),
      promoPrice, promoLabel: promoPrice === null ? '' : draft.promoLabel.trim().slice(0, 60), promoEnds }
    setState({ kind: 'busy', text: 'Enregistrement…' })
    try {
      if (formation) { await setDoc(doc(fs(), 'formations', formation.id), data); setState({ kind: 'ok', text: 'Formation enregistrée.' }) }
      else {
        const id = `${slug(data.title) || 'formation'}-${Math.random().toString(36).slice(2, 6)}`
        await setDoc(doc(fs(), 'formations', id), data)
        if (pendingFile) await uploadCover(pendingFile, id)
        onCreated(id)
      }
    } catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }

  const uploadCover = async (file: File | undefined, targetId = formation?.id) => {
    if (!file || !targetId) return
    setState({ kind: 'busy', text: 'Envoi de l’image…' })
    try {
      const { thumb, image } = await prepareImage(file)
      const batch = writeBatch(fs())
      batch.set(doc(fs(), 'formationCovers', targetId), { image })
      batch.update(doc(fs(), 'formations', targetId), { thumb, hasCover: true })
      await batch.commit()
      setDraft(d => ({ ...d, thumb, hasCover: true }))
      setState({ kind: 'ok', text: 'Fiche mise à jour.' })
    } catch (e) { setState({ kind: 'error', text: (e as Error).message === 'too-large' ? 'Image trop lourde.' : 'Échec de l’envoi de l’image.' }) }
  }

  const removeCover = async () => {
    if (!formation || !window.confirm('Retirer la fiche (image) de cette formation ?')) return
    const batch = writeBatch(fs())
    batch.delete(doc(fs(), 'formationCovers', formation.id))
    batch.update(doc(fs(), 'formations', formation.id), { thumb: '', hasCover: false })
    await batch.commit().catch(() => setState({ kind: 'error', text: 'Échec.' }))
    setDraft(d => ({ ...d, thumb: '', hasCover: false }))
  }

  const remove = async () => {
    if (!formation || !window.confirm(`Supprimer définitivement « ${formation.title} » et tout son contenu ? Les élèves inscrits perdront l’accès aux leçons.`)) return
    setState({ kind: 'busy', text: 'Suppression…' })
    try {
      const lessons = await getDocs(collection(fs(), 'formationContent', formation.id, 'lessons'))
      const batch = writeBatch(fs())
      lessons.docs.forEach(l => batch.delete(l.ref))
      batch.delete(doc(fs(), 'formationCovers', formation.id))
      batch.delete(doc(fs(), 'formations', formation.id))
      await batch.commit()
      onDeleted()
    } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }

  const input = (label: string, key: 'title' | 'short' | 'duration' | 'level' | 'format', placeholder = '') => <div className="field"><label htmlFor={`fm-${key}`}>{label}</label>
    <div className="field-control"><input id={`fm-${key}`} value={draft[key]} placeholder={placeholder} maxLength={key === 'short' ? 200 : 120} onChange={e => set(key, e.currentTarget.value)} /></div></div>

  return <div className="settings-grid">
    <GlassCard className="auth-card">
      <h3>Informations</h3>
      {input('Titre', 'title', 'Ex. Design graphique')}
      {input('Courte description (cartes)', 'short', 'Une phrase qui résume la formation')}
      <div className="field"><label htmlFor="fm-desc">Présentation détaillée</label>
        <textarea id="fm-desc" className="fm-textarea" rows={6} value={draft.description} onChange={e => set('description', e.currentTarget.value)} placeholder="Laissez une ligne vide entre deux paragraphes." /></div>
      <div className="field"><label htmlFor="fm-learn">Ce que l’élève va apprendre <span className="optional">(un élément par ligne)</span></label>
        <textarea id="fm-learn" className="fm-textarea" rows={5} value={learnText} onChange={e => setLearnText(e.currentTarget.value)} placeholder={'Maîtriser les bases de la composition\nCréer un logo professionnel'} /></div>
      <div className="fm-row3">{input('Durée', 'duration', 'Ex. 4 semaines')}{input('Niveau', 'level', 'Ex. Débutant')}{input('Format', 'format', 'Ex. Vidéos en ligne')}</div>
    </GlassCard>

    <div className="fm-side">
      <GlassCard className="auth-card">
        <h3>Prix et publication</h3>
        <div className="fm-row2">
          <div className="field"><label htmlFor="fm-price">Prix <span className="optional">(vide = à confirmer, 0 = gratuit)</span></label>
            <div className="field-control"><input id="fm-price" type="number" inputMode="decimal" min={0} step="any" value={priceText} onChange={e => setPriceText(e.currentTarget.value)} /></div></div>
          <div className="field"><label htmlFor="fm-cur">Devise</label>
            <div className="field-control"><select id="fm-cur" className="fm-select" value={draft.currency} onChange={e => set('currency', e.currentTarget.value as Draft['currency'])}><option value="HTG">HTG (gourdes)</option><option value="USD">USD (dollars)</option></select></div></div>
        </div>
        <fieldset className="pay-fieldset fm-promo-box">
          <legend><Percent size={14} aria-hidden="true" /> Prix spécial / réduction <span className="optional">(facultatif)</span></legend>
          <div className="fm-row2">
            <div className="field"><label htmlFor="fm-promo">Prix spécial ({draft.currency})</label>
              <div className="field-control"><input id="fm-promo" type="number" inputMode="decimal" min={0} step="any" value={promoText} placeholder="Vide = pas de promo" onChange={e => setPromoText(e.currentTarget.value)} /></div></div>
            <div className="field"><label htmlFor="fm-promo-end">Fin de l’offre <span className="optional">(facultatif)</span></label>
              <div className="field-control"><input id="fm-promo-end" type="date" value={promoEndText} onChange={e => setPromoEndText(e.currentTarget.value)} /></div></div>
          </div>
          <div className="field"><label htmlFor="fm-promo-label">Libellé affiché <span className="optional">(ex. « Offre de lancement »)</span></label>
            <div className="field-control"><input id="fm-promo-label" maxLength={60} value={draft.promoLabel} onChange={e => set('promoLabel', e.currentTarget.value)} /></div></div>
          {(() => {
            const p = Number(priceText), q = Number(promoText)
            if (!priceText.trim() || !promoText.trim() || !(q < p) || p <= 0) return <p className="field-hint">Le prix spécial remplace le prix normal sur le site (prix barré + badge de réduction) jusqu’à la date de fin.</p>
            return <p className="form-success">Réduction de {Math.round((1 - q / p) * 100)} % : {formatPrice(q, draft.currency)} au lieu de {formatPrice(p, draft.currency)}</p>
          })()}
        </fieldset>
        <div className="field"><label htmlFor="fm-order">Ordre d’affichage</label>
          <div className="field-control"><input id="fm-order" type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></div></div>
        <label className="check fm-publish"><input type="checkbox" checked={draft.published} onChange={e => set('published', e.currentTarget.checked)} />
          <span>{draft.published ? <><Eye size={15} aria-hidden="true" /> Publiée sur le site</> : <><EyeOff size={15} aria-hidden="true" /> Masquée (brouillon)</>}</span></label>
      </GlassCard>

      <GlassCard className="auth-card">
        <h3>Conditions et avantages</h3>
        <p className="field-hint">Cochez uniquement ce qui est réellement proposé : ces éléments s’affichent sur la fiche de la formation.</p>
        <label className="check"><input type="checkbox" checked={draft.lifetimeAccess} onChange={e => set('lifetimeAccess', e.currentTarget.checked)} /><span>Accès à vie au contenu</span></label>
        <label className="check"><input type="checkbox" checked={draft.certificate} onChange={e => set('certificate', e.currentTarget.checked)} /><span>Certificat délivré à la fin</span></label>
        <label className="check"><input type="checkbox" checked={draft.mentoring} onChange={e => set('mentoring', e.currentTarget.checked)} /><span>Suivi personnalisé</span></label>
        <div className="field"><label htmlFor="fm-perks">Avantages supplémentaires <span className="optional">(un par ligne)</span></label>
          <textarea id="fm-perks" className="fm-textarea" rows={3} value={perksText} onChange={e => setPerksText(e.currentTarget.value)} placeholder={'Groupe WhatsApp des élèves\nModèles prêts à l’emploi'} /></div>
      </GlassCard>

      <GlassCard className="auth-card">
        <h3>Fiche de la formation</h3>
        {!formation ? <>
          {pendingPreview ? <img className="fm-cover" src={pendingPreview} alt="Image choisie" /> : <p className="field-hint">Choisissez l’image (affiche) de la formation. Elle sera envoyée à la création et apparaîtra sur le site.</p>}
          <div className="gallery-admin-actions">
            <button type="button" className="chip" onClick={() => fileInput.current?.click()}><ImagePlus size={14} aria-hidden="true" /> {pendingFile ? 'Changer l’image' : 'Choisir une image'}</button>
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={e => { const f = e.currentTarget.files?.[0]; if (f) { setPendingFile(f); setPendingPreview(URL.createObjectURL(f)) } e.currentTarget.value = '' }} />
          </div>
        </> : <>
          {draft.thumb ? <img className="fm-cover" src={draft.thumb} alt="Fiche actuelle" /> : <p className="field-hint">Aucune image. Ajoutez la fiche (affiche) de la formation : elle apparaît sur la carte et sur la page de détail.</p>}
          <div className="gallery-admin-actions">
            <button type="button" className="chip" onClick={() => fileInput.current?.click()}><ImagePlus size={14} aria-hidden="true" /> {draft.thumb ? 'Remplacer l’image' : 'Ajouter une image'}</button>
            {draft.thumb && <button type="button" className="chip chip-danger" onClick={removeCover}><Trash2 size={14} aria-hidden="true" /> Retirer</button>}
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={e => { void uploadCover(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
          </div>
        </>}
      </GlassCard>
    </div>

    <div className="settings-save fm-save">
      {state.kind === 'ok' && <p className="form-success" role="status">{state.text}</p>}
      {state.kind === 'busy' && <p className="form-success" role="status">{state.text}</p>}
      {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> {formation ? 'Enregistrer' : 'Créer la formation'}</button>
        {formation && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer la formation</button>}
      </div>
    </div>
  </div>
}

export function LessonsEditor({ formationId }: { formationId: string }) {
  const [lessons, setLessons] = useState<Lesson[] | null>(null)
  const [editing, setEditing] = useState<Lesson | null>(null)
  const [error, setError] = useState('')
  useEffect(() => onSnapshot(collection(fs(), 'formationContent', formationId, 'lessons'),
    snap => setLessons(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Lesson, 'id'>) })).sort((a, b) => a.order - b.order)), () => setLessons([])), [formationId])

  const ref = (id: string) => doc(fs(), 'formationContent', formationId, 'lessons', id)
  const newLesson = (): Lesson => ({ id: '', section: lessons?.[lessons.length - 1]?.section ?? '', title: '', videoUrl: '', text: '', resources: [], order: (lessons?.reduce((m, l) => Math.max(m, l.order), 0) ?? 0) + 1 })
  const swap = async (a: Lesson, b: Lesson) => {
    const batch = writeBatch(fs()); batch.update(ref(a.id), { order: b.order }); batch.update(ref(b.id), { order: a.order })
    await batch.commit().catch(() => setError('Échec du déplacement.'))
  }

  if (editing) return <LessonForm lesson={editing} onCancel={() => setEditing(null)} onSave={async l => {
    const { id, ...data } = l
    try {
      if (id) await updateDoc(ref(id), data)
      else await setDoc(doc(collection(fs(), 'formationContent', formationId, 'lessons')), data)
      setEditing(null)
    } catch { setError('Échec de l’enregistrement de la leçon.') }
  }} />

  return <GlassCard className="auth-card">
    <div className="gallery-admin-head"><div><h3>Leçons</h3><p className="field-hint">Visibles uniquement par les élèves inscrits. Vidéos : liens YouTube (non répertorié conseillé), Vimeo ou Google Drive.</p></div>
      <button type="button" className="button button-primary" onClick={() => setEditing(newLesson())}><Plus size={18} aria-hidden="true" /> Ajouter une leçon</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {lessons === null ? <p className="optional">Chargement…</p> : lessons.length === 0 ? <p className="optional">Aucune leçon pour le moment.</p> :
      <ol className="fm-lessons">{lessons.map((l, i) => <li key={l.id}>
        <span className="fm-lesson-num">{i + 1}</span>
        <div className="fm-info">{l.section && <small>{l.section}</small>}<strong>{l.title}</strong>
          <small>{l.videoUrl ? (toEmbedUrl(l.videoUrl) ? <><Video size={12} aria-hidden="true" /> Vidéo</> : '⚠️ Lien vidéo non reconnu') : 'Sans vidéo'}{l.resources?.length ? ` · ${l.resources.length} document${l.resources.length > 1 ? 's' : ''}` : ''}</small></div>
        <div className="gallery-admin-actions">
          <button type="button" className="chip" disabled={i === 0} onClick={() => swap(l, lessons[i - 1])} aria-label="Monter"><ArrowUp size={14} /></button>
          <button type="button" className="chip" disabled={i === lessons.length - 1} onClick={() => swap(l, lessons[i + 1])} aria-label="Descendre"><ArrowDown size={14} /></button>
          <button type="button" className="chip" onClick={() => setEditing(l)}><Pencil size={14} aria-hidden="true" /> Modifier</button>
          <button type="button" className="chip chip-danger" onClick={() => { if (window.confirm(`Supprimer la leçon « ${l.title} » ?`)) deleteDoc(ref(l.id)).catch(() => setError('Échec de la suppression.')) }}><Trash2 size={14} aria-hidden="true" /></button>
        </div>
      </li>)}</ol>}
  </GlassCard>
}

function LessonForm({ lesson, onCancel, onSave }: { lesson: Lesson; onCancel: () => void; onSave: (l: Lesson) => Promise<void> }) {
  const [draft, setDraft] = useState(lesson)
  const [busy, setBusy] = useState(false)
  // One resource per line: "Title | https://link" (a bare link is accepted too).
  const [resText, setResText] = useState((lesson.resources ?? []).map(r => `${r.label} | ${r.url}`).join('\n'))
  const resources = resText.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const [a, b] = line.includes('|') ? line.split('|').map(s => s.trim()) : ['', line]
    return { label: (a || b).slice(0, 80), url: b }
  })
  const badRes = resources.filter(r => !/^https?:\/\/\S+$/i.test(r.url))
  const embed = toEmbedUrl(draft.videoUrl)
  const field = (label: string, key: 'section' | 'title' | 'videoUrl', placeholder: string) => <div className="field"><label htmlFor={`ls-${key}`}>{label}</label>
    <div className="field-control"><input id={`ls-${key}`} value={draft[key]} placeholder={placeholder} onChange={e => { const value = e.currentTarget.value; setDraft(d => ({ ...d, [key]: value })) }} /></div></div>
  return <GlassCard className="auth-card">
    <h3>{lesson.id ? 'Modifier la leçon' : 'Nouvelle leçon'}</h3>
    {field('Module / chapitre (facultatif)', 'section', 'Ex. Module 1 : Les bases')}
    {field('Titre de la leçon', 'title', 'Ex. Introduction à la couleur')}
    {field('Lien de la vidéo (facultatif)', 'videoUrl', 'https://youtu.be/…')}
    {draft.videoUrl && (embed ? <div className="video-frame fm-preview"><iframe src={embed} title="Aperçu" allowFullScreen /></div> : <p className="field-error">Lien non reconnu : utilisez un lien YouTube, Vimeo ou Google Drive.</p>)}
    <div className="field"><label htmlFor="ls-text">Texte / notes de la leçon <span className="optional">(facultatif)</span></label>
      <textarea id="ls-text" className="fm-textarea" rows={6} value={draft.text} onChange={e => { const value = e.currentTarget.value; setDraft(d => ({ ...d, text: value })) }} /></div>
    <div className="field"><label htmlFor="ls-res">Documents et ressources <span className="optional">(facultatif · une par ligne : Titre | lien)</span></label>
      <textarea id="ls-res" className="fm-textarea" rows={4} value={resText} onChange={e => setResText(e.currentTarget.value)} placeholder={'Support du cours (PDF) | https://drive.google.com/…\nModèles Canva | https://www.canva.com/…'} />
      {badRes.length > 0 ? <p className="field-error">Lien invalide : {badRes.map(r => r.url).join(', ')} (doit commencer par https://)</p> : resources.length > 0 && <p className="field-hint">{resources.length} ressource{resources.length > 1 ? 's' : ''} : visibles par les élèves sous la leçon.</p>}</div>
    <div className="form-actions">
      <button type="button" className="button button-ghost" onClick={onCancel} disabled={busy}>Annuler</button>
      <button type="button" className="button button-primary" disabled={busy || draft.title.trim().length < 2 || badRes.length > 0} onClick={async () => { setBusy(true); await onSave({ ...draft, title: draft.title.trim(), section: draft.section.trim(), resources }); setBusy(false) }}><Save size={16} aria-hidden="true" /> Enregistrer</button>
    </div>
  </GlassCard>
}
