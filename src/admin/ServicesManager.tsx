import { useEffect, useMemo, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore'
import { ArrowLeft, ChevronLeft, ChevronRight, Download, FolderPlus, ImagePlus, Images, X, Megaphone, Pencil, Plus, Save, Tag, Trash2 } from 'lucide-react'
import { BoostManager } from './BoostManager'
import { syncRechargeCatalog } from '../lib/recharges'
import { db } from '../lib/firebase'
import { GlassCard } from '../components/ui'
import { categories as staticCategories } from '../data/services'
import { designGroups } from '../data/design'
import { builtInCategoryIds, catalogueDocs, iconLabels, serviceIcons, toCategoryDoc, toServiceDoc } from '../lib/services'
import type { CategoryDoc, ServiceCategoryId, ServiceDoc } from '../lib/services'
import { removeServiceImage, useServiceThumbs } from '../lib/service-images'
import { useAuth } from '../lib/auth'
import { applyMediaToService, useMediaList } from './mediaAdmin'
import { MediaPicker } from './MediaLibrary'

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
  const [custom, setCustom] = useState<CategoryDoc[]>([])
  const [editingCategory, setEditingCategory] = useState<CategoryDoc | null>(null)
  // Recharges (Wise, USDT…) always have their service here: created if missing.
  useEffect(() => { void syncRechargeCatalog().catch(() => 0) }, [])
  useEffect(() => onSnapshot(collection(fs(), 'serviceCategories'), snap => setCustom(snap.docs.map(d => toCategoryDoc(d.id, d.data())).sort((a, b) => a.order - b.order)), () => setCustom([])), [])
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const thumbs = useServiceThumbs()
  useEffect(() => onSnapshot(collection(fs(), 'services'),
    snap => setItems(snap.docs.map(d => toServiceDoc(d.id, d.data()))), () => setItems([])), [])
  const allCategories = useMemo(() => [
    ...staticCategories.map(c => ({ id: c.id, title: c.title, custom: null as CategoryDoc | null })),
    ...custom.map(c => ({ id: c.id, title: c.title, custom: c as CategoryDoc | null })),
  ], [custom])
  const byCategory = useMemo(() => allCategories.map(c => ({ ...c, items: (items ?? []).filter(s => s.category === c.id).sort((a, b) => a.order - b.order) })), [allCategories, items])
 
  const blank = (category: ServiceCategoryId, order: number): ServiceDoc => ({ id: '', category, name: '', description: '', icon: 'sparkles', price: '', bullets: [], group: category === 'design' ? 'identite' : '', order, published: true, gallery: [] })
  const newCategory = (): CategoryDoc => ({ id: '', title: '', short: '', description: '', icon: 'sparkles', order: custom.length + 1, published: true, home: false })

  if (editing) return <ServiceForm item={editing} categories={allCategories} onDone={() => setEditing(null)} />
  if (editingCategory) return <CategoryForm item={editingCategory} taken={allCategories.map(c => c.id)} serviceCount={(items ?? []).filter(s => s.category === editingCategory.id).length}
    onDone={created => { setEditingCategory(null); if (created) setEditing(blank(created, 1)) }} />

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

  return <div className="gallery-admin">
    <div className="gallery-admin-head">
      <div><h3>Services</h3><p className="field-hint">Services affichés sur la page Services, avec leur prix (facultatif). Les tarifs de boost Facebook et TikTok se modifient dans « Tarifs de boostage ».</p></div>
      {items !== null && items.length > 0 && <button type="button" className="button button-primary admin-small" onClick={() => setEditingCategory(newCategory())}><FolderPlus size={16} aria-hidden="true" /> Nouveau pôle / catégorie</button>}
    </div>
    {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
    {state.kind === 'ok' && <p className="form-success" role="status">{state.text}</p>}
    {items === null ? <p className="optional">Chargement…</p> : items.length === 0
      ? <GlassCard><p>Les services sont encore ceux intégrés au site. Importez-les pour pouvoir les modifier, en ajouter ou en supprimer depuis l’administration.</p>
          <button type="button" className="button button-primary" onClick={importCatalogue} disabled={state.kind === 'busy'}><Download size={18} aria-hidden="true" /> {state.kind === 'busy' ? 'Import…' : 'Importer les services actuels'}</button></GlassCard>
      : byCategory.map(c => <section key={c.id} className="services-admin-group">
          <div className="gallery-admin-head"><h3>{c.title} <span className="optional">({c.items.length})</span>{c.custom && !c.custom.published && <span className="status status-pending"> Masquée</span>}</h3>
            <div className="media-actions">
              {c.custom && <button type="button" className="chip" onClick={() => setEditingCategory(c.custom)}><Pencil size={14} aria-hidden="true" /> Catégorie</button>}
              <button type="button" className="chip" onClick={() => setEditing(blank(c.id as ServiceCategoryId, c.items.length + 1))}><Plus size={14} aria-hidden="true" /> Ajouter un service</button></div></div>
          {c.items.length === 0 ? <GlassCard><p>Aucun service dans cette catégorie.</p></GlassCard> :
            <ul className="fm-list">{c.items.map(s => { const Icon = serviceIcons[s.icon]; return <li key={s.id}><GlassCard className="fm-row">
              {thumbs[s.id] ? <img className="sv-list-thumb" src={thumbs[s.id]} alt="" /> : <span className="acc-service-icon"><Icon size={18} aria-hidden="true" /></span>}
              <div className="fm-info"><strong>{s.name}</strong><small>{s.price || 'Prix sur demande'}{s.group ? ` · ${designGroups.find(g => g.id === s.group)?.title}` : ''}</small></div>
              <span className={`status ${s.published ? 'status-paid' : 'status-pending'}`}>{s.published ? 'Affiché' : 'Masqué'}</span>
              <div className="fm-actions"><button type="button" className="chip" onClick={() => setEditing(s)}><Pencil size={14} aria-hidden="true" /> Modifier</button></div>
            </GlassCard></li> })}</ul>}
        </section>)}
  </div>
}

// Service form in steps: 1. information, 2. price, 3. image, 4. publication.
// A new service can get its image right away: it is published together with the service.
function ServiceForm({ item, categories, onDone }: { item: ServiceDoc; categories: { id: string; title: string }[]; onDone: () => void }) {
  const [draft, setDraft] = useState(item)
  const [bullets, setBullets] = useState(item.bullets.join('\n'))
  const [pendingMediaId, setPendingMediaId] = useState('')
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const set = <K extends keyof ServiceDoc>(k: K, v: ServiceDoc[K]) => setDraft(d => ({ ...d, [k]: v }))
  const Icon = serviceIcons[draft.icon]

  const save = async () => {
    const name = draft.name.trim(), description = draft.description.trim()
    if (name.length < 2 || description.length < 5) { setState({ kind: 'error', text: 'Étape 1 : le nom et la description sont obligatoires.' }); return }
    const data = {
      category: draft.category, name, description, icon: draft.icon, price: draft.price.trim().slice(0, 60),
      bullets: bullets.split('\n').map(b => b.trim()).filter(Boolean).slice(0, 12),
      group: draft.category === 'design' ? (draft.group || 'digital') : '', order: draft.order, published: draft.published,
      gallery: draft.gallery.slice(0, MAX_GALLERY),
    }
    setState({ kind: 'busy', text: 'Enregistrement…' })
    const ref = draft.id ? doc(fs(), 'services', draft.id) : doc(collection(fs(), 'services'))
    try { await setDoc(ref, data) }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }); return }
    if (!draft.id && pendingMediaId) {
      setState({ kind: 'busy', text: 'Publication de l’image…' })
      try { await applyMediaToService(ref.id, pendingMediaId) }
      catch {
        setDraft(d => ({ ...d, id: ref.id })); setPendingMediaId('')
        setState({ kind: 'error', text: 'Service enregistré, mais l’image n’a pas pu être publiée. Choisissez-la de nouveau à l’étape 3.' })
        return
      }
    }
    onDone()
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
    <GlassCard className="auth-card pm-form sv-form">
      <h3>{item.id ? `Modifier « ${item.name} »` : 'Nouveau service'}</h3>

      <fieldset className="sv-step">
        <legend><span className="sv-step-num">1</span> Informations du service</legend>
        <div className="fm-row2">
          <div className="field"><label htmlFor="sv-cat">Catégorie</label>
            <div className="field-control"><select id="sv-cat" className="fm-select" value={draft.category} onChange={e => { const c = e.currentTarget.value as ServiceCategoryId; setDraft(d => ({ ...d, category: c, group: c === 'design' ? (d.group || 'identite') : '' })) }}>
              {categories.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div></div>
          {draft.category === 'design' && <div className="field"><label htmlFor="sv-group">Groupe</label>
            <div className="field-control"><select id="sv-group" className="fm-select" value={draft.group || 'digital'} onChange={e => set('group', e.currentTarget.value as ServiceDoc['group'])}>
              {designGroups.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select></div></div>}
        </div>
        <div className="field"><label htmlFor="sv-name">Nom du service</label><div className="field-control"><input id="sv-name" value={draft.name} maxLength={80} placeholder="Ex. Montage vidéo" onChange={e => set('name', e.currentTarget.value)} /></div></div>
        <div className="field"><label htmlFor="sv-desc">Description courte</label>
          <textarea id="sv-desc" className="fm-textarea" rows={2} maxLength={240} value={draft.description} placeholder="Une ou deux phrases : ce que le client obtient." onChange={e => set('description', e.currentTarget.value)} /></div>
        <div className="field"><label htmlFor="sv-bullets">Détails <span className="optional">(facultatif, un par ligne)</span></label>
          <textarea id="sv-bullets" className="fm-textarea" rows={3} value={bullets} onChange={e => setBullets(e.currentTarget.value)} /></div>
      </fieldset>

      <fieldset className="sv-step">
        <legend><span className="sv-step-num">2</span> Prix du service</legend>
        <div className="field"><label htmlFor="sv-price">Prix <span className="optional">(facultatif)</span></label>
          <div className="field-control"><input id="sv-price" value={draft.price} maxLength={60} placeholder="Ex. À partir de 1 500 HTG" onChange={e => set('price', e.currentTarget.value)} /></div>
          <p className="field-hint">Vide = « Prix sur demande ».</p></div>
      </fieldset>

      <fieldset className="sv-step">
        <legend><span className="sv-step-num">3</span> Image qui représente le service</legend>
        <ServiceImageField serviceId={draft.id} name={draft.name} pendingMediaId={pendingMediaId} setPendingMediaId={setPendingMediaId} />
        <GalleryField name={draft.name} gallery={draft.gallery} setGallery={g => set('gallery', g)} />
        <div className="field"><label htmlFor="sv-icon">Icône de secours <span className="optional">(affichée seulement sans image)</span></label>
          <div className="field-control sv-icon-row"><span className="acc-service-icon"><Icon size={18} aria-hidden="true" /></span>
            <select id="sv-icon" className="fm-select" value={draft.icon} onChange={e => set('icon', e.currentTarget.value)}>
              {Object.keys(serviceIcons).map(k => <option key={k} value={k}>{iconLabels[k] ?? k}</option>)}</select></div></div>
      </fieldset>

      <fieldset className="sv-step">
        <legend><span className="sv-step-num">4</span> Publication</legend>
        <div className="fm-row2">
          <div className="field"><label htmlFor="sv-order">Ordre</label><div className="field-control"><input id="sv-order" type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></div></div>
        </div>
        <label className="check fm-publish"><input type="checkbox" checked={draft.published} onChange={e => set('published', e.currentTarget.checked)} /><span>{draft.published ? 'Affiché sur le site' : 'Masqué'}</span></label>
      </fieldset>

      {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
      {state.kind === 'busy' && <p className="field-hint" role="status">{state.text}</p>}
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> {draft.id ? 'Enregistrer' : 'Créer le service'}</button>
        {draft.id && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </GlassCard>
  </>
}

// Service image. Existing service: saved right away. New service: chosen now (library or import),
// published when the service is created.
export function ServiceImageField({ serviceId, name, pendingMediaId, setPendingMediaId }: { serviceId: string; name: string; pendingMediaId: string; setPendingMediaId: (id: string) => void }) {
  const thumbs = useServiceThumbs()
  const media = useMediaList()
  const current = serviceId ? thumbs[serviceId] : media?.find(m => m.id === pendingMediaId)?.thumb
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const [picking, setPicking] = useState(false)
  const { user } = useAuth()
  const pickFromLibrary = async (mediaId: string) => {
    setPicking(false)
    if (!serviceId) { setPendingMediaId(mediaId); setState({ kind: 'ok', text: 'Image choisie : elle sera publiée avec le service.' }); return }
    setState({ kind: 'busy', text: 'Publication de l’image…' })
    try { await applyMediaToService(serviceId, mediaId); setState({ kind: 'ok', text: 'Image enregistrée.' }) }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement. Vérifiez votre connexion.' }) }
  }
  const remove = async () => {
    if (!serviceId) { setPendingMediaId(''); setState({ kind: 'idle' }); return }
    if (!window.confirm(`Retirer l’image de « ${name} » ? L’icône de secours sera affichée.`)) return
    setState({ kind: 'busy', text: 'Suppression…' })
    try { await removeServiceImage(serviceId); setState({ kind: 'ok', text: 'Image retirée.' }) }
    catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }
  return <div className="field sv-image">
    <div className="sv-image-row">
      <div className="sv-image-preview">{current ? <img src={current} alt={`Image de ${name || 'ce service'}`} /> : <ImagePlus size={24} aria-hidden="true" />}</div>
      <div className="sv-image-actions">
        <button type="button" className="button button-ghost" disabled={state.kind === 'busy'} onClick={() => setPicking(true)}><Images size={16} aria-hidden="true" /> {current ? 'Changer l’image' : 'Choisir ou importer une image'}</button>
        {current && <button type="button" className="button button-ghost fm-delete" disabled={state.kind === 'busy'} onClick={() => void remove()}><Trash2 size={16} aria-hidden="true" /> Retirer</button>}
        <p className="field-hint">Recadrée en carré, affichée à côté du service ; le client clique pour la voir en grand.{serviceId ? ' Enregistrée tout de suite.' : ' Publiée à la création du service.'}</p>
      </div>
    </div>
    {picking && user && <MediaPicker adminUid={user.uid} title={`Image du service « ${name || 'nouveau service'} »`} folder="services" aspect="1:1" onPick={id => void pickFromLibrary(id)} onClose={() => setPicking(false)} />}
    {state.text && <p className={state.kind === 'error' ? 'form-error' : state.kind === 'ok' ? 'form-success' : 'field-hint'} role="status">{state.text}</p>}
  </div>
}

// Extra images of a service (examples of work, other views…): chosen in the library, saved with
// the service ("Enregistrer"), shown to the customer in the photo viewer of the service.
const MAX_GALLERY = 12
function GalleryField({ name, gallery, setGallery }: { name: string; gallery: string[]; setGallery: (g: string[]) => void }) {
  const media = useMediaList()
  const { user } = useAuth()
  const [picking, setPicking] = useState(false)
  const byId = new Map((media ?? []).map(m => [m.id, m]))
  const move = (i: number, step: number) => { const g = [...gallery]; const j = i + step; if (j < 0 || j >= g.length) return; [g[i], g[j]] = [g[j], g[i]]; setGallery(g) }
  return <div className="field sv-gallery">
    <span className="sv-image-label">Images supplémentaires <span className="optional">({gallery.length}/{MAX_GALLERY}, facultatif)</span></span>
    <p className="field-hint">Exemples de réalisations ou autres vues du service. Le client les fait défiler en cliquant sur l’image du service. Enregistrées avec le bouton en bas du formulaire.</p>
    {gallery.length > 0 && <ul className="sv-gallery-list">{gallery.map((id, i) => {
      const m = byId.get(id)
      return <li key={id}>
        {m ? <img src={m.thumb} alt={m.alt} /> : <span className="sv-gallery-missing">{media === null ? '…' : 'Image supprimée'}</span>}
        <span className="sv-gallery-actions">
          <button type="button" className="icon-button" aria-label="Déplacer vers la gauche" disabled={i === 0} onClick={() => move(i, -1)}><ChevronLeft size={15} /></button>
          <button type="button" className="icon-button" aria-label="Déplacer vers la droite" disabled={i === gallery.length - 1} onClick={() => move(i, 1)}><ChevronRight size={15} /></button>
          <button type="button" className="icon-button sv-gallery-remove" aria-label="Retirer de la galerie" onClick={() => setGallery(gallery.filter(x => x !== id))}><X size={15} /></button>
        </span>
      </li>
    })}</ul>}
    {gallery.length < MAX_GALLERY && <button type="button" className="button button-ghost" onClick={() => setPicking(true)}><Images size={16} aria-hidden="true" /> Ajouter des images</button>}
    {picking && user && <MediaPicker adminUid={user.uid} title={`Images supplémentaires de « ${name || 'ce service'} »`} folder="services" aspect="4:3"
      onPick={id => { if (!gallery.includes(id)) setGallery([...gallery, id].slice(0, MAX_GALLERY)); setPicking(false) }} onClose={() => setPicking(false)} />}
  </div>
}

// New category of services (a new section of the Services page, e.g. "Création de sites internet").
const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
function CategoryForm({ item, taken, serviceCount, onDone }: { item: CategoryDoc; taken: string[]; serviceCount: number; onDone: (createdId?: string) => void }) {
  const [draft, setDraft] = useState(item)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const set = <K extends keyof CategoryDoc>(k: K, v: CategoryDoc[K]) => setDraft(d => ({ ...d, [k]: v }))
  const Icon = serviceIcons[draft.icon]

  const save = async () => {
    const title = draft.title.trim(), short = (draft.short.trim() || title).slice(0, 40), description = draft.description.trim().slice(0, 240)
    if (title.length < 3) { setState({ kind: 'error', text: 'Le nom de la catégorie est obligatoire (3 caractères au moins).' }); return }
    let id = item.id
    if (!id) {
      const base = slugify(title) || 'categorie'
      id = base.length < 2 ? `${base}-1` : base
      for (let n = 2; taken.includes(id) || builtInCategoryIds.includes(id) || id === 'formations'; n++) id = `${base.slice(0, 36)}-${n}`
    }
    setState({ kind: 'busy', text: 'Enregistrement…' })
    try {
      await setDoc(doc(fs(), 'serviceCategories', id), { title, short, description, icon: draft.icon, order: draft.order, published: draft.published, home: draft.home })
      onDone(item.id ? undefined : id)
    } catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }
  const remove = async () => {
    if (serviceCount > 0) { setState({ kind: 'error', text: `Cette catégorie contient encore ${serviceCount} service(s). Déplacez-les ou supprimez-les d’abord.` }); return }
    if (!window.confirm(`Supprimer la catégorie « ${item.title} » ?`)) return
    try { await deleteDoc(doc(fs(), 'serviceCategories', item.id)); onDone() } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }

  return <>
    <button type="button" className="back-link fm-back" onClick={() => onDone()}><ArrowLeft size={16} aria-hidden="true" /> Services</button>
    <GlassCard className="auth-card pm-form sv-form">
      <h3>{item.id ? `Catégorie « ${item.title} »` : 'Nouvelle catégorie de services'}</h3>
      <p className="field-hint">Une nouvelle section de la page Services, avec ses propres services (un nouveau pôle). Elle apparaît sur le site dès qu’elle contient au moins un service affiché.</p>
      <div className="field"><label htmlFor="cat-title">Nom de la catégorie</label>
        <div className="field-control"><input id="cat-title" value={draft.title} maxLength={80} placeholder="Ex. Création de sites internet" onChange={e => set('title', e.currentTarget.value)} /></div></div>
      <div className="fm-row2">
        <div className="field"><label htmlFor="cat-short">Nom court <span className="optional">(boutons du menu)</span></label>
          <div className="field-control"><input id="cat-short" value={draft.short} maxLength={40} placeholder="Ex. Sites internet" onChange={e => set('short', e.currentTarget.value)} /></div></div>
        <div className="field"><label htmlFor="cat-icon">Icône</label>
          <div className="field-control sv-icon-row"><span className="acc-service-icon"><Icon size={18} aria-hidden="true" /></span>
            <select id="cat-icon" className="fm-select" value={draft.icon} onChange={e => set('icon', e.currentTarget.value)}>
              {Object.keys(serviceIcons).map(k => <option key={k} value={k}>{iconLabels[k] ?? k}</option>)}</select></div></div>
      </div>
      <div className="field"><label htmlFor="cat-desc">Description <span className="optional">(facultatif)</span></label>
        <textarea id="cat-desc" className="fm-textarea" rows={2} maxLength={240} value={draft.description} placeholder="Une phrase qui présente la catégorie." onChange={e => set('description', e.currentTarget.value)} /></div>
      <div className="fm-row2">
        <div className="field"><label htmlFor="cat-order">Ordre <span className="optional">(après les 3 catégories principales)</span></label>
          <div className="field-control"><input id="cat-order" type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></div></div>
      </div>
      <label className="check fm-publish"><input type="checkbox" checked={draft.published} onChange={e => set('published', e.currentTarget.checked)} /><span>{draft.published ? 'Affichée sur le site' : 'Masquée'}</span></label>
      <label className="check fm-publish"><input type="checkbox" checked={draft.home} onChange={e => set('home', e.currentTarget.checked)} /><span>Nouveau pôle : afficher aussi sur la page d’accueil (« Domaines d’expertise »)</span></label>
      {draft.home && <p className="field-hint">La carte utilise la description ci-dessus et les 3 premiers services. Choisissez sa photo dans Gestion des images → Page d’accueil (sans photo, l’icône est affichée). Elle apparaît quand la catégorie contient au moins un service affiché.</p>}
      {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={() => void save()} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> {item.id ? 'Enregistrer' : 'Créer et ajouter un service'}</button>
        {item.id && <button type="button" className="button button-ghost fm-delete" onClick={() => void remove()}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </GlassCard>
  </>
}
