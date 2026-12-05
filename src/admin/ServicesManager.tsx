import { useEffect, useMemo, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore'
import { ArrowLeft, Download, ImagePlus, Megaphone, Pencil, Plus, Save, Tag, Trash2 } from 'lucide-react'
import { BoostManager } from './BoostManager'
import { db } from '../lib/firebase'
import { GlassCard } from '../components/ui'
import { categories as staticCategories } from '../data/services'
import { designGroups } from '../data/design'
import { catalogueDocs, iconLabels, serviceIcons, toServiceDoc } from '../lib/services'
import type { ServiceCategoryId, ServiceDoc } from '../lib/services'
import { removeServiceImage, saveServiceImage, useServiceThumbs } from '../lib/service-images'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
type Feedback = { kind: 'idle' | 'busy' | 'error' | 'ok'; text?: string }

// Admin: services and prices. Two parts: the services list (name, description, price…) and the
// boost price grid (Facebook plans, TikTok daily plan).
export function ServicesManager() {
  const [part, setPart] = useState<'services' | 'boost'>('services')
  return <>
    <div className="chip-row filter-row">
      <button type="button" className={`chip ${part === 'services' ? 'is-active' : ''}`} onClick={() => setPart('services')}><Tag size={14} aria-hidden="true" /> Services et prix</button>
      <button type="button" className={`chip ${part === 'boost' ? 'is-active' : ''}`} onClick={() => setPart('boost')}><Megaphone size={14} aria-hidden="true" /> Tarifs de boostage</button>
    </div>
    {part === 'services' ? <ServicesList /> : <BoostManager />}
  </>
}

// Services shown on the Services page, by category.
function ServicesList() {
  const [items, setItems] = useState<ServiceDoc[] | null>(null)
  const [editing, setEditing] = useState<ServiceDoc | null>(null)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  useEffect(() => onSnapshot(collection(fs(), 'services'),
    snap => setItems(snap.docs.map(d => toServiceDoc(d.id, d.data()))), () => setItems([])), [])
  const byCategory = useMemo(() => staticCategories.map(c => ({ ...c, items: (items ?? []).filter(s => s.category === c.id).sort((a, b) => a.order - b.order) })), [items])

  if (editing) return <ServiceForm item={editing} onDone={() => setEditing(null)} />

  const importCatalogue = async () => {
    const docs = catalogueDocs()
    if (!window.confirm(`Importer les ${docs.length} services actuels du site ? Vous pourrez ensuite les modifier ici.`)) return
    setState({ kind: 'busy' })
    try {
      const batch = writeBatch(fs())
      docs.forEach(d => batch.set(doc(collection(fs(), 'services')), d))
      await batch.commit()
      setState({ kind: 'ok', text: 'Catalogue importé.' })
    } catch { setState({ kind: 'error', text: 'Échec de l’import. Vérifiez votre connexion.' }) }
  }
  const blank = (category: ServiceCategoryId, order: number): ServiceDoc => ({ id: '', category, name: '', description: '', icon: 'sparkles', price: '', bullets: [], group: category === 'design' ? 'identite' : '', order, published: true })

  return <div className="gallery-admin">
    <div className="gallery-admin-head">
      <div><h3>Services</h3><p className="field-hint">Services affichés sur la page Services, avec leur prix (facultatif). Les tarifs de boost Facebook et TikTok se modifient dans « Tarifs de boostage ».</p></div>
    </div>
    {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
    {state.kind === 'ok' && <p className="form-success" role="status">{state.text}</p>}
    {items === null ? <p className="optional">Chargement…</p> : items.length === 0
      ? <GlassCard><p>Les services sont encore ceux intégrés au site. Importez-les pour pouvoir les modifier, en ajouter ou en supprimer depuis l’administration.</p>
          <button type="button" className="button button-primary" onClick={importCatalogue} disabled={state.kind === 'busy'}><Download size={18} aria-hidden="true" /> {state.kind === 'busy' ? 'Import…' : 'Importer les services actuels'}</button></GlassCard>
      : byCategory.map(c => <section key={c.id} className="services-admin-group">
          <div className="gallery-admin-head"><h3>{c.title} <span className="optional">({c.items.length})</span></h3>
            <button type="button" className="chip" onClick={() => setEditing(blank(c.id as ServiceCategoryId, c.items.length + 1))}><Plus size={14} aria-hidden="true" /> Ajouter</button></div>
          {c.items.length === 0 ? <GlassCard><p>Aucun service dans cette catégorie.</p></GlassCard> :
            <ul className="fm-list">{c.items.map(s => { const Icon = serviceIcons[s.icon]; return <li key={s.id}><GlassCard className="fm-row">
              <span className="acc-service-icon"><Icon size={18} aria-hidden="true" /></span>
              <div className="fm-info"><strong>{s.name}</strong><small>{s.price || 'Prix sur demande'}{s.group ? ` · ${designGroups.find(g => g.id === s.group)?.title}` : ''}</small></div>
              <span className={`status ${s.published ? 'status-paid' : 'status-pending'}`}>{s.published ? 'Affiché' : 'Masqué'}</span>
              <div className="fm-actions"><button type="button" className="chip" onClick={() => setEditing(s)}><Pencil size={14} aria-hidden="true" /> Modifier</button></div>
            </GlassCard></li> })}</ul>}
        </section>)}
  </div>
}

function ServiceForm({ item, onDone }: { item: ServiceDoc; onDone: () => void }) {
  const [draft, setDraft] = useState(item)
  const [bullets, setBullets] = useState(item.bullets.join('\n'))
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const set = <K extends keyof ServiceDoc>(k: K, v: ServiceDoc[K]) => setDraft(d => ({ ...d, [k]: v }))
  const Icon = serviceIcons[draft.icon]

  const save = async () => {
    const name = draft.name.trim(), description = draft.description.trim()
    if (name.length < 2 || description.length < 5) { setState({ kind: 'error', text: 'Le nom et la description sont obligatoires.' }); return }
    const data = {
      category: draft.category, name, description, icon: draft.icon, price: draft.price.trim().slice(0, 60),
      bullets: bullets.split('\n').map(b => b.trim()).filter(Boolean).slice(0, 12),
      group: draft.category === 'design' ? (draft.group || 'digital') : '', order: draft.order, published: draft.published,
    }
    setState({ kind: 'busy' })
    try { await setDoc(draft.id ? doc(fs(), 'services', draft.id) : doc(collection(fs(), 'services')), data); onDone() }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }
  const remove = async () => {
    if (!draft.id || !window.confirm(`Supprimer le service « ${draft.name} » ?`)) return
    try {
      await deleteDoc(doc(fs(), 'services', draft.id))
      await removeServiceImage(draft.id).catch(() => { /* no image */ })
      onDone()
    } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }

  return <>
    <button type="button" className="back-link fm-back" onClick={onDone}><ArrowLeft size={16} aria-hidden="true" /> Services</button>
    <GlassCard className="auth-card pm-form">
      <h3>{item.id ? `Modifier « ${item.name} »` : 'Nouveau service'}</h3>
      <div className="fm-row2">
        <div className="field"><label htmlFor="sv-cat">Catégorie</label>
          <div className="field-control"><select id="sv-cat" className="fm-select" value={draft.category} onChange={e => { const c = e.currentTarget.value as ServiceCategoryId; setDraft(d => ({ ...d, category: c, group: c === 'design' ? (d.group || 'identite') : '' })) }}>
            {staticCategories.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div></div>
        {draft.category === 'design' && <div className="field"><label htmlFor="sv-group">Groupe</label>
          <div className="field-control"><select id="sv-group" className="fm-select" value={draft.group || 'digital'} onChange={e => set('group', e.currentTarget.value as ServiceDoc['group'])}>
            {designGroups.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select></div></div>}
      </div>
      <div className="field"><label htmlFor="sv-name">Nom du service</label><div className="field-control"><input id="sv-name" value={draft.name} maxLength={80} onChange={e => set('name', e.currentTarget.value)} /></div></div>
      <div className="field"><label htmlFor="sv-desc">Description courte</label>
        <textarea id="sv-desc" className="fm-textarea" rows={2} maxLength={240} value={draft.description} onChange={e => set('description', e.currentTarget.value)} /></div>
      <div className="fm-row2">
        <div className="field"><label htmlFor="sv-price">Prix <span className="optional">(facultatif)</span></label>
          <div className="field-control"><input id="sv-price" value={draft.price} maxLength={60} placeholder="Ex. À partir de 1 500 HTG" onChange={e => set('price', e.currentTarget.value)} /></div>
          <p className="field-hint">Vide = « Prix sur demande ».</p></div>
        <div className="field"><label htmlFor="sv-icon">Icône</label>
          <div className="field-control sv-icon-row"><span className="acc-service-icon"><Icon size={18} aria-hidden="true" /></span>
            <select id="sv-icon" className="fm-select" value={draft.icon} onChange={e => set('icon', e.currentTarget.value)}>
              {Object.keys(serviceIcons).map(k => <option key={k} value={k}>{iconLabels[k] ?? k}</option>)}</select></div></div>
      </div>
      <ServiceImageField serviceId={item.id} name={draft.name} />
      <div className="field"><label htmlFor="sv-bullets">Détails <span className="optional">(facultatif, un par ligne)</span></label>
        <textarea id="sv-bullets" className="fm-textarea" rows={4} value={bullets} onChange={e => setBullets(e.currentTarget.value)} /></div>
      <div className="fm-row2">
        <div className="field"><label htmlFor="sv-order">Ordre</label><div className="field-control"><input id="sv-order" type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></div></div>
      </div>
      <label className="check fm-publish"><input type="checkbox" checked={draft.published} onChange={e => set('published', e.currentTarget.checked)} /><span>{draft.published ? 'Affiché sur le site' : 'Masqué'}</span></label>
      {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button>
        {item.id && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </GlassCard>
  </>
}

// Description image: saved right away (independently of the "Enregistrer" button of the form).
function ServiceImageField({ serviceId, name }: { serviceId: string; name: string }) {
  const thumbs = useServiceThumbs()
  const current = serviceId ? thumbs[serviceId] : undefined
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const upload = async (file: File | undefined) => {
    if (!file || !serviceId) return
    setState({ kind: 'busy', text: 'Envoi de l’image…' })
    try { await saveServiceImage(serviceId, file); setState({ kind: 'ok', text: 'Image enregistrée.' }) }
    catch (e) {
      const m = (e as Error).message
      setState({ kind: 'error', text: m === 'not-an-image' ? 'Ce fichier n’est pas une image.' : m === 'too-large' ? 'Image trop lourde, essayez une image plus petite.' : 'Échec de l’envoi. Vérifiez votre connexion.' })
    }
  }
  const remove = async () => {
    if (!window.confirm(`Retirer l’image de « ${name} » ?`)) return
    setState({ kind: 'busy', text: 'Suppression…' })
    try { await removeServiceImage(serviceId); setState({ kind: 'ok', text: 'Image retirée.' }) }
    catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }
  return <div className="field sv-image">
    <span className="sv-image-label">Image de description <span className="optional">(facultatif)</span></span>
    {!serviceId ? <p className="field-hint">Enregistrez d’abord le service, puis rouvrez-le pour ajouter une image.</p> : <div className="sv-image-row">
      <div className="sv-image-preview">{current ? <img src={current} alt={`Image de ${name}`} /> : <ImagePlus size={24} aria-hidden="true" />}</div>
      <div className="sv-image-actions">
        <label className="button button-ghost sv-image-pick">
          <ImagePlus size={16} aria-hidden="true" /> {current ? 'Remplacer l’image' : 'Ajouter une image'}
          <input type="file" accept="image/*" className="sr-only" disabled={state.kind === 'busy'} onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void upload(file) }} />
        </label>
        {current && <button type="button" className="button button-ghost fm-delete" disabled={state.kind === 'busy'} onClick={remove}><Trash2 size={16} aria-hidden="true" /> Retirer</button>}
        <p className="field-hint">Affichée en petit à côté du service ; le client clique pour la voir en grand. Enregistrée tout de suite.</p>
      </div>
    </div>}
    {state.text && <p className={state.kind === 'error' ? 'form-error' : state.kind === 'ok' ? 'form-success' : 'field-hint'} role="status">{state.text}</p>}
  </div>
}
