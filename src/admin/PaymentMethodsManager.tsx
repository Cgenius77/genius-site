import { useEffect, useRef, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore'
import { ArrowLeft, ImagePlus, Pencil, Plus, Save, Trash2 } from 'lucide-react'
import { db } from '../lib/firebase'
import { encodeImage } from '../lib/image'
import { toMethod } from '../lib/payments'
import type { PaymentMethod } from '../lib/payments'
import { GlassCard } from '../components/ui'
import { MethodLogo } from '../components/method-logo'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }

// Admin: add / edit / disable / delete the payment methods shown for deposits and formation payments.
export function PaymentMethodsManager() {
  const [methods, setMethods] = useState<PaymentMethod[] | null>(null)
  const [editing, setEditing] = useState<PaymentMethod | null>(null)
  useEffect(() => onSnapshot(collection(fs(), 'paymentMethods'),
    snap => setMethods(snap.docs.map(d => toMethod(d.id, d.data())).sort((a, b) => a.order - b.order)), () => setMethods([])), [])

  if (editing) return <MethodForm method={editing} onDone={() => setEditing(null)} />
  const blank = (): PaymentMethod => ({ id: '', name: '', account: '', holder: '', currency: 'HTG', instruction: '', logo: '', color: '#0a7cff', enabled: true, order: (methods?.length ?? 0) + 1 })

  return <div className="gallery-admin">
    <div className="gallery-admin-head">
      <div><h3>Moyens de paiement</h3><p className="field-hint">Utilisés pour les dépôts sur le solde et pour le paiement des formations.</p></div>
      <button type="button" className="button button-primary" onClick={() => setEditing(blank())}><Plus size={18} aria-hidden="true" /> Ajouter un moyen</button>
    </div>
    {methods === null ? <p className="optional">Chargement…</p> : methods.length === 0 ? <GlassCard><p>Aucun moyen de paiement.</p></GlassCard> :
      <ul className="fm-list">{methods.map(m => <li key={m.id}><GlassCard className="fm-row">
        <MethodLogo method={m} size={44} />
        <div className="fm-info"><strong>{m.name}</strong><small>{m.account}{m.holder ? ` · ${m.holder}` : ''} · {m.currency}</small></div>
        <span className={`status ${m.enabled ? 'status-paid' : 'status-pending'}`}>{m.enabled ? 'Actif' : 'Désactivé'}</span>
        <div className="fm-actions"><button type="button" className="chip" onClick={() => setEditing(m)}><Pencil size={14} aria-hidden="true" /> Modifier</button></div>
      </GlassCard></li>)}</ul>}
  </div>
}

function MethodForm({ method, onDone }: { method: PaymentMethod; onDone: () => void }) {
  const [draft, setDraft] = useState(method)
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'error'; text?: string }>({ kind: 'idle' })
  const logoInput = useRef<HTMLInputElement>(null)
  const set = <K extends keyof PaymentMethod>(k: K, v: PaymentMethod[K]) => setDraft(d => ({ ...d, [k]: v }))

  const pickLogo = async (file: File | undefined) => {
    if (!file) return
    try { set('logo', await encodeImage(file, 160, 0.9)) } catch { setState({ kind: 'error', text: 'Image de logo invalide.' }) }
  }

  const save = async () => {
    if (draft.name.trim().length < 2 || draft.account.trim().length < 3) { setState({ kind: 'error', text: 'Le nom et le numéro / l’adresse sont obligatoires.' }); return }
    const id = draft.id || draft.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || `methode-${Date.now()}`
    const { id: _id, ...data } = { ...draft, name: draft.name.trim(), account: draft.account.trim(), holder: draft.holder.trim(), instruction: draft.instruction.trim() }
    setState({ kind: 'busy' })
    try { await setDoc(doc(fs(), 'paymentMethods', id), data); onDone() } catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }

  const remove = async () => {
    if (!draft.id || !window.confirm(`Supprimer « ${draft.name} » ? Il ne sera plus proposé aux clients.`)) return
    try { await deleteDoc(doc(fs(), 'paymentMethods', draft.id)); onDone() } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
  }

  const input = (label: string, key: 'name' | 'account' | 'holder', placeholder: string) => <div className="field"><label htmlFor={`pm-${key}`}>{label}</label>
    <div className="field-control"><input id={`pm-${key}`} value={draft[key]} placeholder={placeholder} maxLength={key === 'account' ? 120 : 60} onChange={e => set(key, e.currentTarget.value)} /></div></div>

  return <div className="gallery-admin">
    <button type="button" className="back-link fm-back" onClick={onDone}><ArrowLeft size={16} aria-hidden="true" /> Moyens de paiement</button>
    <GlassCard className="auth-card pm-form">
      <h3>{method.id ? `Modifier « ${method.name} »` : 'Nouveau moyen de paiement'}</h3>
      <div className="pm-logo-row">
        <MethodLogo method={draft} size={64} />
        <div className="gallery-admin-actions">
          <button type="button" className="chip" onClick={() => logoInput.current?.click()}><ImagePlus size={14} aria-hidden="true" /> {draft.logo ? 'Changer le logo' : 'Ajouter le logo'}</button>
          {draft.logo && <button type="button" className="chip chip-danger" onClick={() => set('logo', '')}><Trash2 size={14} aria-hidden="true" /> Retirer</button>}
          {!draft.logo && <label className="pm-color">Couleur <input type="color" value={draft.color} onChange={e => set('color', e.currentTarget.value)} /></label>}
          <input ref={logoInput} type="file" accept="image/*" hidden onChange={e => { void pickLogo(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
        </div>
      </div>
      {input('Nom', 'name', 'Ex. MonCash')}
      {input(draft.currency === 'USD' ? 'Adresse du portefeuille' : 'Numéro', 'account', draft.currency === 'USD' ? 'Ex. adresse TRC20' : '+509 …')}
      {input('Nom du titulaire', 'holder', 'Ex. Alexis Messi')}
      <div className="fm-row2">
        <div className="field"><label htmlFor="pm-cur">Devise créditée</label>
          <div className="field-control"><select id="pm-cur" className="fm-select" value={draft.currency} onChange={e => set('currency', e.currentTarget.value as PaymentMethod['currency'])}><option value="HTG">HTG (gourdes)</option><option value="USD">USD (dollars)</option></select></div></div>
        <div className="field"><label htmlFor="pm-order">Ordre</label>
          <div className="field-control"><input id="pm-order" type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></div></div>
      </div>
      <div className="field"><label htmlFor="pm-ins">Instruction affichée au client <span className="optional">(facultatif)</span></label>
        <textarea id="pm-ins" className="fm-textarea" rows={3} maxLength={300} value={draft.instruction} onChange={e => set('instruction', e.currentTarget.value)} placeholder="Ex. Envoyez le montant par transfert MonCash puis gardez le SMS de confirmation." /></div>
      <label className="check fm-publish"><input type="checkbox" checked={draft.enabled} onChange={e => set('enabled', e.currentTarget.checked)} /><span>{draft.enabled ? 'Actif (proposé aux clients)' : 'Désactivé (masqué)'}</span></label>
      {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button>
        {method.id && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </GlassCard>
  </div>
}
