import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { ArrowDown, ArrowLeft, ArrowUp, BarChart3, Check, Clock, HandCoins, Pencil, Plus, Save, Star, Trash2, Users, X, MessageSquareQuote } from 'lucide-react'
import { kindOfUrl, useCommunityLinks } from '../lib/community'
import type { CommunityLink } from '../lib/community'
import { db } from '../lib/firebase'
import { GlassCard } from '../components/ui'
import { useServiceCategories } from '../lib/services'
import { emptyAffiliation, serviceKey, useAffiliationSettings, useDeliveryTimes, useStats, useTestimonials } from '../lib/site'
import type { AffiliationSettings, RateKey, Stat, Testimonial } from '../lib/site'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
type Part = 'stats' | 'avis' | 'affiliation' | 'delivery' | 'community'
const parts: { id: Part; label: string; icon: typeof Star }[] = [
  { id: 'stats', label: 'Chiffres clés', icon: BarChart3 },
  { id: 'avis', label: 'Avis clients', icon: MessageSquareQuote },
  { id: 'affiliation', label: 'Commissions', icon: HandCoins },
  { id: 'delivery', label: 'Délais de livraison', icon: Clock },
  { id: 'community', label: 'Communauté WhatsApp', icon: Users },
]

type Feedback = { kind: 'idle' | 'busy' | 'error' | 'ok'; text?: string }
const Message = ({ state }: { state: Feedback }) => state.kind === 'error' ? <p className="form-error" role="alert">{state.text}</p>
  : state.kind === 'ok' ? <p className="form-success" role="status">{state.text}</p> : null

// Admin: content shown on the public site. Nothing is pre-filled; an empty list is hidden on the site.
export function SiteContentManager({ pendingReviews = 0 }: { pendingReviews?: number }) {
  // Opened from an old #avis link, or reviews waiting: start on the reviews.
  const [part, setPart] = useState<Part>(() => window.location.hash === '#avis' ? 'avis' : 'stats')
  return <div className="gallery-admin">
    <div className="chip-row filter-row">{parts.map(({ id, label, icon: Icon }) => <button key={id} type="button" className={`chip ${part === id ? 'is-active' : ''}`} onClick={() => setPart(id)}><Icon size={14} aria-hidden="true" /> {label}{id === 'avis' && pendingReviews > 0 && <span className="chip-count">{pendingReviews}</span>}</button>)}</div>
    {part === 'stats' ? <StatsAdmin /> : part === 'avis' ? <ReviewsManager /> : part === 'affiliation' ? <AffiliationAdmin /> : part === 'community' ? <CommunityAdmin /> : <DeliveryAdmin />}
  </div>
}

// ---------- Chiffres clés ----------
function StatsAdmin() {
  const stats = useStats()
  const [editing, setEditing] = useState<Stat | null>(null)
  if (editing) return <StatForm stat={editing} onDone={() => setEditing(null)} />
  return <>
    <div className="gallery-admin-head">
      <div><h3>Chiffres clés</h3><p className="field-hint">Affichés sur la page d’accueil. La section reste masquée tant qu’aucun chiffre n’est ajouté.</p></div>
      <button type="button" className="button button-primary" onClick={() => setEditing({ id: '', value: '', label: '', order: (stats?.length ?? 0) + 1 })}><Plus size={18} aria-hidden="true" /> Ajouter un chiffre</button>
    </div>
    {stats === null ? <p className="optional">Chargement…</p> : stats.length === 0 ? <GlassCard><p>Aucun chiffre pour le moment. La section est masquée sur le site.</p></GlassCard> :
      <ul className="fm-list">{stats.map(s => <li key={s.id}><GlassCard className="fm-row">
        <div className="fm-info"><strong>{s.value}</strong><small>{s.label}</small></div>
        <div className="fm-actions"><button type="button" className="chip" onClick={() => setEditing(s)}><Pencil size={14} aria-hidden="true" /> Modifier</button></div>
      </GlassCard></li>)}</ul>}
  </>
}

function StatForm({ stat, onDone }: { stat: Stat; onDone: () => void }) {
  const [draft, setDraft] = useState(stat)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const save = async () => {
    const value = draft.value.trim(), label = draft.label.trim()
    if (!value || !label) { setState({ kind: 'error', text: 'La valeur et le libellé sont obligatoires.' }); return }
    setState({ kind: 'busy' })
    try {
      const ref = draft.id ? doc(fs(), 'stats', draft.id) : doc(collection(fs(), 'stats'))
      await setDoc(ref, { value, label, order: draft.order }); onDone()
    } catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }
  const remove = async () => {
    if (!draft.id || !window.confirm(`Supprimer le chiffre « ${draft.value} ${draft.label} » ?`)) return
    try { await deleteDoc(doc(fs(), 'stats', draft.id)); onDone() } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }
  return <>
    <button type="button" className="back-link fm-back" onClick={onDone}><ArrowLeft size={16} aria-hidden="true" /> Chiffres clés</button>
    <GlassCard className="auth-card pm-form">
      <h3>{stat.id ? 'Modifier le chiffre' : 'Nouveau chiffre'}</h3>
      <div className="fm-row2">
        <div className="field"><label htmlFor="st-value">Valeur</label><div className="field-control"><input id="st-value" value={draft.value} maxLength={20} placeholder="Ex. 250+" onChange={e => setDraft({ ...draft, value: e.currentTarget.value })} /></div></div>
        <div className="field"><label htmlFor="st-order">Ordre</label><div className="field-control"><input id="st-order" type="number" value={draft.order} onChange={e => setDraft({ ...draft, order: Number(e.currentTarget.value) || 0 })} /></div></div>
      </div>
      <div className="field"><label htmlFor="st-label">Libellé</label><div className="field-control"><input id="st-label" value={draft.label} maxLength={80} placeholder="Ex. clients accompagnés" onChange={e => setDraft({ ...draft, label: e.currentTarget.value })} /></div></div>
      <p className="field-hint">Indiquez uniquement des chiffres réels et vérifiables.</p>
      <Message state={state} />
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button>
        {stat.id && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </GlassCard>
  </>
}

// ---------- Avis clients ----------
// Reviews submitted by customers arrive unpublished: the admin publishes, edits or refuses them.
// The admin can also add a review received elsewhere (with the customer's consent).
export function ReviewsManager() {
  const items = useTestimonials(true)
  const [editing, setEditing] = useState<Testimonial | null>(null)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  if (editing) return <TestimonialForm item={editing} onDone={() => setEditing(null)} />
  const pending = (items ?? []).filter(t => !t.published && t.userId)
  const others = (items ?? []).filter(t => t.published || !t.userId)
  const publish = async (t: Testimonial) => {
    setState({ kind: 'busy' })
    try { await updateDoc(doc(fs(), 'testimonials', t.id), { published: true, order: t.order || others.length + 1 }); setState({ kind: 'ok', text: 'Avis de ' + t.name + ' publié sur le site.' }) }
    catch { setState({ kind: 'error', text: 'Échec de la publication.' }) }
  }
  const refuse = async (t: Testimonial) => {
    if (!window.confirm('Refuser et supprimer l’avis de « ' + t.name + ' » ? Le client pourra en déposer un nouveau.')) return
    try { await deleteDoc(doc(fs(), 'testimonials', t.id)); setState({ kind: 'ok', text: 'Avis refusé.' }) }
    catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }
  const stars = (n: number) => n > 0 ? [1, 2, 3, 4, 5].map(n => <Star key={n} size={16} aria-hidden="true" className={n <= n ? 'is-on' : ''} />) : 'Sans note'
  return <div className="gallery-admin">
    <p className="field-hint">Les clients connectés peuvent laisser un avis depuis leur compte. Il n’apparaît sur le site qu’après votre validation.</p>
    <Message state={state} />
    <h3>À valider <span className="optional">({pending.length})</span></h3>
    {items === null ? <p className="optional">Chargement…</p> : pending.length === 0 ? <GlassCard><p>Aucun avis en attente.</p></GlassCard> :
      <ul className="fm-list">{pending.map(t => <li key={t.id}><GlassCard className="review-card">
        <div className="review-head"><strong>{t.name}{t.role ? ' · ' + t.role : ''}</strong><span className="review-stars" role="img" aria-label={t.rating + ' sur 5'}>{stars(t.rating)}</span></div>
        <p className="review-text">{t.text}</p>
        {t.createdAt && <small className="optional">Reçu le {t.createdAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</small>}
        <div className="form-actions">
          <button type="button" className="button button-ghost" onClick={() => refuse(t)}><X size={16} aria-hidden="true" /> Refuser</button>
          <button type="button" className="button button-ghost" onClick={() => setEditing(t)}><Pencil size={16} aria-hidden="true" /> Modifier</button>
          <button type="button" className="button button-primary" onClick={() => publish(t)} disabled={state.kind === 'busy'}><Check size={18} aria-hidden="true" /> Publier</button>
        </div>
      </GlassCard></li>)}</ul>}

    <div className="gallery-admin-head">
      <h3>Publiés et masqués <span className="optional">({others.length})</span></h3>
      <button type="button" className="button button-ghost" onClick={() => setEditing({ id: '', name: '', role: '', text: '', rating: 5, order: others.length + 1, published: true })}><Plus size={18} aria-hidden="true" /> Ajouter un avis</button>
    </div>
    {items !== null && (others.length === 0 ? <GlassCard><p>Aucun avis publié. La section « Ce que disent nos clients » est masquée sur le site.</p></GlassCard> :
      <ul className="fm-list">{others.map(t => <li key={t.id}><GlassCard className="fm-row">
        <div className="fm-info"><strong>{t.name}{t.role ? ' · ' + t.role : ''}</strong><small>{t.text.length > 90 ? t.text.slice(0, 90) + '…' : t.text}</small></div>
        <span className={'status ' + (t.published ? 'status-paid' : 'status-pending')}>{t.published ? 'Publié' : 'Masqué'}</span>
        <div className="fm-actions"><button type="button" className="chip" onClick={() => setEditing(t)}><Pencil size={14} aria-hidden="true" /> Modifier</button></div>
      </GlassCard></li>)}</ul>)}
  </div>
}

function TestimonialForm({ item, onDone }: { item: Testimonial; onDone: () => void }) {
  const [draft, setDraft] = useState(item)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const set = <K extends keyof Testimonial>(k: K, v: Testimonial[K]) => setDraft(d => ({ ...d, [k]: v }))
  const save = async () => {
    const name = draft.name.trim(), role = draft.role.trim(), text = draft.text.trim()
    if (name.length < 2 || text.length < 10) { setState({ kind: 'error', text: 'Le nom (2 caractères min.) et le texte (10 caractères min.) sont obligatoires.' }); return }
    setState({ kind: 'busy' })
    try {
      const data = { name, role, text, rating: draft.rating, order: draft.order, published: draft.published }
      if (draft.id) await updateDoc(doc(fs(), 'testimonials', draft.id), data)
      else await setDoc(doc(collection(fs(), 'testimonials')), data)
      onDone()
    } catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }
  const remove = async () => {
    if (!draft.id || !window.confirm(`Supprimer le témoignage de « ${draft.name} » ?`)) return
    try { await deleteDoc(doc(fs(), 'testimonials', draft.id)); onDone() } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }
  return <>
    <button type="button" className="back-link fm-back" onClick={onDone}><ArrowLeft size={16} aria-hidden="true" /> Avis clients</button>
    <GlassCard className="auth-card pm-form">
      <h3>{item.id ? `Modifier l’avis de ${item.name}` : 'Nouvel avis'}</h3>
      <div className="fm-row2">
        <div className="field"><label htmlFor="tm-name">Nom du client</label><div className="field-control"><input id="tm-name" value={draft.name} maxLength={80} onChange={e => set('name', e.currentTarget.value)} /></div></div>
        <div className="field"><label htmlFor="tm-role">Activité ou ville <span className="optional">(facultatif)</span></label><div className="field-control"><input id="tm-role" value={draft.role} maxLength={80} onChange={e => set('role', e.currentTarget.value)} /></div></div>
      </div>
      <div className="field"><label htmlFor="tm-text">Témoignage</label>
        <textarea id="tm-text" className="fm-textarea" rows={4} maxLength={600} value={draft.text} onChange={e => set('text', e.currentTarget.value)} /></div>
      <div className="fm-row2">
        <div className="field"><label htmlFor="tm-rating">Note</label>
          <div className="field-control"><select id="tm-rating" className="fm-select" value={draft.rating} onChange={e => set('rating', Number(e.currentTarget.value))}>
            <option value={0}>Sans note</option>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></div></div>
        <div className="field"><label htmlFor="tm-order">Ordre</label><div className="field-control"><input id="tm-order" type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></div></div>
      </div>
      <label className="check fm-publish"><input type="checkbox" checked={draft.published} onChange={e => set('published', e.currentTarget.checked)} /><span>{draft.published ? 'Publié sur le site' : 'Masqué'}</span></label>
      <p className="field-hint">Publiez uniquement des témoignages réels, avec l’accord du client.</p>
      <Message state={state} />
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button>
        {item.id && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </GlassCard>
  </>
}

// ---------- Commissions d'affiliation ----------
const rateFields: { key: RateKey; label: string }[] = [
  { key: 'servicesRate', label: 'Commission sur les services' },
  { key: 'formationsRate', label: 'Commission sur les formations' },
  { key: 'agentsRate', label: 'Commission sur les nouveaux agents' },
]

function AffiliationAdmin() {
  const settings = useAffiliationSettings()
  const [draft, setDraft] = useState<Record<RateKey, string> | null>(null)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  useEffect(() => {
    if (settings && !draft) setDraft(Object.fromEntries(rateFields.map(f => [f.key, settings[f.key] === null ? '' : String(settings[f.key])])) as Record<RateKey, string>)
  }, [settings, draft])
  if (!draft) return <p className="optional">Chargement…</p>

  const save = async () => {
    const next: AffiliationSettings = { ...emptyAffiliation }
    for (const { key, label } of rateFields) {
      const raw = draft[key].trim().replace(',', '.')
      if (!raw) continue
      const value = Number(raw)
      if (!Number.isFinite(value) || value < 0 || value > 100) { setState({ kind: 'error', text: `${label} : indiquez un pourcentage entre 0 et 100, ou laissez vide.` }); return }
      next[key] = Math.round(value * 100) / 100
    }
    setState({ kind: 'busy' })
    try { await setDoc(doc(fs(), 'settings', 'affiliation'), { ...next, commissionsEnabled: false, updatedAt: serverTimestamp() }); setState({ kind: 'ok', text: 'Taux enregistrés.' }) }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }

  return <GlassCard className="auth-card pm-form">
    <h3>Taux de commission</h3>
    <p className="field-hint">Affichés sur la page Affiliation. Un champ vide affiche « Taux à venir ».</p>
    <p className="legal-notice" role="note">Les commissions ne sont pas encore calculées ni versées : ces taux sont uniquement informatifs tant que les règles du programme ne sont pas validées.</p>
    {rateFields.map(({ key, label }) => <div className="field" key={key}><label htmlFor={`af-${key}`}>{label} <span className="optional">(%)</span></label>
      <div className="field-control"><input id={`af-${key}`} inputMode="decimal" value={draft[key]} placeholder="Ex. 10" onChange={e => { const v = e.currentTarget.value; setDraft(d => d && ({ ...d, [key]: v })) }} /></div></div>)}
    <Message state={state} />
    <div className="gallery-admin-actions"><button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button></div>
  </GlassCard>
}

// ---------- Délais de livraison ----------
function DeliveryAdmin() {
  const categories = useServiceCategories()
  const times = useDeliveryTimes()
  const [draft, setDraft] = useState<Record<string, string> | null>(null)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  useEffect(() => { if (times && !draft) setDraft(times) }, [times, draft])
  if (!draft) return <p className="optional">Chargement…</p>

  const save = async () => {
    const clean = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim().slice(0, 60)]).filter(([, v]) => v))
    setState({ kind: 'busy' })
    try { await setDoc(doc(fs(), 'settings', 'delivery'), { times: clean, updatedAt: serverTimestamp() }); setState({ kind: 'ok', text: 'Délais enregistrés.' }) }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }

  return <GlassCard className="auth-card pm-form">
    <h3>Délais de livraison par service</h3>
    <p className="field-hint">Affichés à côté de chaque service sur la page Services. Laissez vide pour ne rien afficher.</p>
    {categories.map(category => <fieldset key={category.id} className="delivery-group">
      <legend>{category.title}</legend>
      {category.services.map(service => { const key = serviceKey(service.name); return <div className="field delivery-field" key={key}>
        <label htmlFor={`dl-${key}`}>{service.name}</label>
        <div className="field-control"><input id={`dl-${key}`} value={draft[key] ?? ''} maxLength={60} placeholder="Ex. 24 à 48 h" onChange={e => { const v = e.currentTarget.value; setDraft(d => d && ({ ...d, [key]: v })) }} /></div>
      </div> })}
    </fieldset>)}
    <Message state={state} />
    <div className="gallery-admin-actions"><button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button></div>
  </GlassCard>
}

// ---------- Communauté WhatsApp (Contact page, tab "Communauté") ----------
// Groups and channels added one at a time; the tab is hidden while the list is empty.
type CommunityDraft = Omit<CommunityLink, 'id'> & { id: string }
function CommunityAdmin() {
  const links = useCommunityLinks()
  const [editing, setEditing] = useState<CommunityDraft | null>(null)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  if (links === null) return <p className="optional">Chargement…</p>
  if (editing) return <CommunityForm item={editing} onDone={() => setEditing(null)} />
  const add = (kind: CommunityLink['kind']) => setEditing({ id: '', kind, title: '', description: '', url: '', order: (links.at(-1)?.order ?? 0) + 1 })
  const move = async (i: number, step: number) => {
    const a = links[i], b = links[i + step]
    if (!a || !b) return
    try { await Promise.all([updateDoc(doc(fs(), 'communityLinks', a.id), { order: b.order }), updateDoc(doc(fs(), 'communityLinks', b.id), { order: a.order === b.order ? a.order + step : a.order })]) }
    catch { setState({ kind: 'error', text: 'Échec du déplacement.' }) }
  }
  const remove = async (l: CommunityLink) => {
    if (!window.confirm(`Retirer « ${l.title} » de la communauté ?`)) return
    try { await deleteDoc(doc(fs(), 'communityLinks', l.id)); setState({ kind: 'ok', text: 'Lien retiré.' }) } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }
  return <>
    <div className="gallery-admin-head">
      <div><h3>Communauté WhatsApp</h3><p className="field-hint">Groupes et chaînes affichés dans l’onglet « Communauté » de la page Contact, dans cet ordre. Sans aucun lien, l’onglet est masqué.</p></div>
      <div className="media-actions">
        <button type="button" className="chip" onClick={() => add('group')}><Plus size={14} aria-hidden="true" /> Ajouter un groupe</button>
        <button type="button" className="chip" onClick={() => add('channel')}><Plus size={14} aria-hidden="true" /> Ajouter une chaîne</button>
      </div>
    </div>
    <Message state={state} />
    {links.length === 0 ? <GlassCard><p>Aucun groupe ni chaîne pour le moment.</p></GlassCard>
      : <ul className="fm-list">{links.map((l, i) => <li key={l.id}><GlassCard className="fm-row">
        <span className="acc-service-icon"><Users size={18} aria-hidden="true" /></span>
        <div className="fm-info"><strong>{l.title}</strong><small>{l.kind === 'group' ? 'Groupe WhatsApp' : 'Chaîne WhatsApp'} · {l.url}</small></div>
        <div className="fm-actions">
          <button type="button" className="chip" disabled={i === 0} onClick={() => void move(i, -1)} aria-label={`Monter ${l.title}`}><ArrowUp size={14} aria-hidden="true" /></button>
          <button type="button" className="chip" disabled={i === links.length - 1} onClick={() => void move(i, 1)} aria-label={`Descendre ${l.title}`}><ArrowDown size={14} aria-hidden="true" /></button>
          <button type="button" className="chip" onClick={() => setEditing(l)}><Pencil size={14} aria-hidden="true" /> Modifier</button>
          <button type="button" className="chip chip-danger" onClick={() => void remove(l)} aria-label={`Retirer ${l.title}`}><Trash2 size={14} aria-hidden="true" /></button>
        </div>
      </GlassCard></li>)}</ul>}
  </>
}

function CommunityForm({ item, onDone }: { item: CommunityDraft; onDone: () => void }) {
  const [draft, setDraft] = useState(item)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const set = <K extends keyof CommunityDraft>(k: K, v: CommunityDraft[K]) => setDraft(d => ({ ...d, [k]: v }))
  const save = async () => {
    const title = draft.title.trim().slice(0, 60), description = draft.description.trim().slice(0, 160), url = draft.url.trim()
    if (!title) { setState({ kind: 'error', text: 'Le nom est obligatoire.' }); return }
    const kind = kindOfUrl(url)
    if (kind !== draft.kind) { setState({ kind: 'error', text: draft.kind === 'group' ? 'Lien de groupe invalide : il doit commencer par https://chat.whatsapp.com/' : 'Lien de chaîne invalide : il doit commencer par https://whatsapp.com/channel/' }); return }
    setState({ kind: 'busy' })
    const ref = draft.id ? doc(fs(), 'communityLinks', draft.id) : doc(collection(fs(), 'communityLinks'))
    try { await setDoc(ref, { kind: draft.kind, title, description, url, order: draft.order }); onDone() }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }
  return <>
    <button type="button" className="back-link fm-back" onClick={onDone}><ArrowLeft size={16} aria-hidden="true" /> Communauté</button>
    <GlassCard className="auth-card pm-form">
      <h3>{item.id ? `Modifier « ${item.title} »` : item.kind === 'group' ? 'Nouveau groupe WhatsApp' : 'Nouvelle chaîne WhatsApp'}</h3>
      <div className="field"><label htmlFor="cm-kind">Type</label>
        <div className="field-control"><select id="cm-kind" className="fm-select" value={draft.kind} onChange={e => set('kind', e.currentTarget.value as CommunityLink['kind'])}>
          <option value="group">Groupe WhatsApp</option><option value="channel">Chaîne WhatsApp</option></select></div></div>
      <div className="field"><label htmlFor="cm-title">Nom</label>
        <div className="field-control"><input id="cm-title" value={draft.title} maxLength={60} placeholder={draft.kind === 'group' ? 'Ex. Genius Agency – Entraide' : 'Ex. Genius Agency – Actualités'} onChange={e => set('title', e.currentTarget.value)} /></div></div>
      <div className="field"><label htmlFor="cm-url">Lien</label>
        <div className="field-control"><input id="cm-url" type="url" inputMode="url" value={draft.url} maxLength={200} placeholder={draft.kind === 'group' ? 'https://chat.whatsapp.com/…' : 'https://whatsapp.com/channel/…'} onChange={e => set('url', e.currentTarget.value)} /></div>
        <p className="field-hint">{draft.kind === 'group' ? 'Dans WhatsApp : infos du groupe → Inviter via un lien → Copier le lien.' : 'Dans WhatsApp : votre chaîne → Partager → Copier le lien.'}</p></div>
      <div className="field"><label htmlFor="cm-desc">Description <span className="optional">(facultatif)</span></label>
        <div className="field-control"><input id="cm-desc" value={draft.description} maxLength={160} placeholder="Ce que les membres y trouvent" onChange={e => set('description', e.currentTarget.value)} /></div></div>
      <Message state={state} />
      <div className="gallery-admin-actions"><button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button></div>
    </GlassCard>
  </>
}