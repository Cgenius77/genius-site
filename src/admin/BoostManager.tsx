import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { Plus, Save, Trash2 } from 'lucide-react'
import { db } from '../lib/firebase'
import { GlassCard } from '../components/ui'
import { defaultBoostSettings, toBoostSettings } from '../lib/boost'
import type { BoostSettings } from '../lib/boost'
import { boostImageIds } from '../lib/service-images'
import { ServiceImageField } from './ServicesManager'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
type Row = { views: string; price: string }
type PlanDraft = { id: string; title: string; duration: string; options: Row[] }
type Draft = { plans: PlanDraft[]; daily: Row[] }
type Feedback = { kind: 'idle' | 'busy' | 'error' | 'ok'; text?: string }

const toDraft = (s: BoostSettings): Draft => ({
  plans: s.facebookPlans.map(p => ({ id: p.id, title: p.title, duration: p.duration, options: p.options.map(o => ({ views: o.views, price: String(o.price) })) })),
  daily: s.tiktokDaily.map(o => ({ views: o.views, price: String(o.price) })),
})

// Admin: prices of the Facebook plans and of the TikTok daily plan (Services page and home page).
export function BoostManager() {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [fromSite, setFromSite] = useState(false)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  useEffect(() => onSnapshot(doc(fs(), 'settings', 'boost'), snap => {
    // Load once: later snapshots must not overwrite what the admin is typing.
    setDraft(d => d ?? toDraft(toBoostSettings(snap.data()) ?? defaultBoostSettings()))
    setFromSite(s => s || !snap.exists())
  }, () => setDraft(d => d ?? toDraft(defaultBoostSettings()))), [])
  if (!draft) return <p className="optional">Chargement…</p>

  const update = (fn: (d: Draft) => Draft) => { setDraft(d => d && fn(structuredClone(d))); setState({ kind: 'idle' }) }

  const save = async () => {
    const parseRows = (rows: Row[], where: string) => rows.filter(r => r.views.trim() || r.price.trim()).map(r => {
      const price = Number(r.price.replace(/\s/g, '').replace(',', '.'))
      if (!r.views.trim() || !Number.isFinite(price) || price <= 0) throw new Error(`${where} : chaque ligne doit avoir des vues et un prix supérieur à 0.`)
      return { views: r.views.trim().slice(0, 40), price: Math.round(price) }
    })
    let data
    try {
      data = {
        facebookPlans: draft.plans.filter(p => p.title.trim()).map((p, i) => ({
          id: p.id || `plan-${i + 1}`, title: p.title.trim().slice(0, 60), duration: p.duration.trim().slice(0, 40),
          options: parseRows(p.options, `Facebook – ${p.title.trim()}`),
        })),
        tiktokDaily: parseRows(draft.daily, 'TikTok'),
      }
    } catch (e) { setState({ kind: 'error', text: (e as Error).message }); return }
    setState({ kind: 'busy' })
    try { await setDoc(doc(fs(), 'settings', 'boost'), { ...data, updatedAt: serverTimestamp() }); setFromSite(false); setState({ kind: 'ok', text: 'Tarifs enregistrés : ils sont visibles sur le site.' }) }
    catch { setState({ kind: 'error', text: 'Échec de l’enregistrement. Vérifiez votre connexion.' }) }
  }

  const rowsEditor = (rows: Row[], onChange: (rows: Row[]) => void, prefix: string, priceLabel: string) => <>
    <div className="boost-admin-rows">
      <div className="boost-admin-row is-head" aria-hidden="true"><span>Vues estimées</span><span>{priceLabel}</span><span /></div>
      {rows.map((r, i) => <div key={i} className="boost-admin-row">
        <input aria-label={`Vues, ligne ${i + 1}`} value={r.views} placeholder="Ex. 1.2K à 3.6K" maxLength={40} onChange={e => { const v = e.currentTarget.value; onChange(rows.map((x, j) => j === i ? { ...x, views: v } : x)) }} />
        <input aria-label={`${priceLabel}, ligne ${i + 1}`} inputMode="numeric" value={r.price} placeholder="Ex. 250" onChange={e => { const v = e.currentTarget.value; onChange(rows.map((x, j) => j === i ? { ...x, price: v } : x)) }} />
        <button type="button" className="icon-button" aria-label={`Supprimer la ligne ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
      </div>)}
    </div>
    <button type="button" className="chip" id={`${prefix}-add`} onClick={() => onChange([...rows, { views: '', price: '' }])}><Plus size={14} aria-hidden="true" /> Ajouter une ligne</button>
  </>

  return <div className="gallery-admin">
    <div className="gallery-admin-head"><div><h3>Tarifs de boostage</h3>
      <p className="field-hint">Prix en HTG affichés sur la page Services (onglets Facebook et TikTok) et repris sur l’accueil (« dès … HTG »).</p></div></div>
    {fromSite && <p className="legal-notice" role="note">Ce sont les tarifs actuellement intégrés au site. Modifiez-les puis enregistrez : ils seront gérés depuis l’administration.</p>}

    <GlassCard className="auth-card pm-form">
      <h3>Boostage Facebook</h3>
      <BoostImage id={boostImageIds.facebook} name="Boostage Facebook" />
      {draft.plans.map((plan, pi) => <fieldset key={pi} className="delivery-group">
        <legend>{plan.title || `Plan ${pi + 1}`}</legend>
        <div className="fm-row2">
          <div className="field"><label htmlFor={`bp-title-${pi}`}>Nom du plan</label><div className="field-control"><input id={`bp-title-${pi}`} value={plan.title} maxLength={60} onChange={e => { const v = e.currentTarget.value; update(d => { d.plans[pi].title = v; return d }) }} /></div></div>
          <div className="field"><label htmlFor={`bp-dur-${pi}`}>Durée</label><div className="field-control"><input id={`bp-dur-${pi}`} value={plan.duration} maxLength={40} placeholder="Ex. 7 jours" onChange={e => { const v = e.currentTarget.value; update(d => { d.plans[pi].duration = v; return d }) }} /></div></div>
        </div>
        {rowsEditor(plan.options, rows => update(d => { d.plans[pi].options = rows; return d }), `bp-${pi}`, 'Prix (HTG)')}
        <button type="button" className="button button-ghost fm-delete boost-admin-remove" onClick={() => { if (window.confirm(`Retirer le plan « ${plan.title} » ?`)) update(d => { d.plans.splice(pi, 1); return d }) }}><Trash2 size={16} aria-hidden="true" /> Retirer ce plan</button>
      </fieldset>)}
      <button type="button" className="chip" onClick={() => update(d => { d.plans.push({ id: `plan-${Date.now()}`, title: '', duration: '', options: [{ views: '', price: '' }] }); return d })}><Plus size={14} aria-hidden="true" /> Ajouter un plan Facebook</button>
    </GlassCard>

    <GlassCard className="auth-card pm-form">
      <h3>Boostage TikTok – plan journalier</h3>
      <BoostImage id={boostImageIds.tiktok} name="Boostage TikTok" />
      <p className="field-hint">Prix pour 24 heures. Sur le site, le client choisit le nombre de jours et le prix est multiplié.</p>
      {rowsEditor(draft.daily, rows => update(d => { d.daily = rows; return d }), 'tt', 'Prix par jour (HTG)')}
    </GlassCard>

    {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
    {state.kind === 'ok' && <p className="form-success" role="status">{state.text}</p>}
    <div className="gallery-admin-actions"><button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> {state.kind === 'busy' ? 'Enregistrement…' : 'Enregistrer les tarifs'}</button></div>
  </div>
}

// Image of the Facebook / TikTok boost (home page « Services populaires », boost tabs on the Services page).
// Saved right away, like the image of a service in « Services et prix ».
function BoostImage({ id, name }: { id: string; name: string }) {
  return <div className="boost-image-field">
    <span className="sv-image-label">Image du service <span className="optional">(accueil et page Services)</span></span>
    <ServiceImageField serviceId={id} name={name} pendingMediaId="" setPendingMediaId={() => {}} />
  </div>
}
