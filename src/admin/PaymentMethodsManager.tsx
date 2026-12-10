import { useEffect, useRef, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { ArrowLeft, ImagePlus, Pencil, PlayCircle, Plus, QrCode, Save, Trash2, Zap } from 'lucide-react'
import { saveMoncashSettings, useMoncashSettings } from '../lib/moncash'
import { youtubeId } from '../components/method-guide'
import { db } from '../lib/firebase'
import { encodeImage } from '../lib/image'
import { toMethod, usePaymentQr } from '../lib/payments'
import type { PaymentMethod } from '../lib/payments'
import { GlassCard } from '../components/ui'
import { MethodLogo } from '../components/method-logo'
import { MoncashCard } from './MoncashCard'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }

// Admin: add / edit / disable / delete the payment methods shown for deposits and formation payments.
export function PaymentMethodsManager({ adminUid }: { adminUid: string }) {
  const [methods, setMethods] = useState<PaymentMethod[] | null>(null)
  const [editing, setEditing] = useState<PaymentMethod | null>(null)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const toggle = async (m: PaymentMethod) => {
    setBusyId(m.id); setError('')
    try { await updateDoc(doc(fs(), 'paymentMethods', m.id), { enabled: !m.enabled }) }
    catch { setError(`Impossible de ${m.enabled ? 'désactiver' : 'activer'} « ${m.name} ».`) }
    finally { setBusyId('') }
  }
  const { settings: moncash, loading: moncashLoading } = useMoncashSettings()
  const toggleMoncash = async () => {
    setBusyId('__moncash'); setError('')
    try { await saveMoncashSettings({ ...moncash, enabled: !moncash.enabled }, adminUid) }
    catch { setError('Impossible de modifier MonCash automatique.') }
    finally { setBusyId('') }
  }
  useEffect(() => onSnapshot(collection(fs(), 'paymentMethods'),
    snap => setMethods(snap.docs.map(d => toMethod(d.id, d.data())).sort((a, b) => a.order - b.order)), () => setMethods([])), [])

  if (editing) return <MethodForm method={editing} onDone={() => setEditing(null)} />
  const blank = (): PaymentMethod => ({ id: '', name: '', account: '', holder: '', currency: 'HTG', instruction: '', logo: '', color: '#0a7cff', enabled: true, agentCode: '', subtitle: '', videoUrl: '', steps: [], qr: false, qrText: '', order: (methods?.length ?? 0) + 1 })

  return <div className="gallery-admin">
    <div className="gallery-admin-head">
      <div><h3>Moyens de paiement</h3><p className="field-hint">Utilisés pour les dépôts sur le solde et pour le paiement des formations.</p></div>
      <button type="button" className="button button-primary" onClick={() => setEditing(blank())}><Plus size={18} aria-hidden="true" /> Ajouter un moyen</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {methods === null ? <p className="optional">Chargement…</p> : methods.length === 0 ? <GlassCard><p>Aucun moyen de paiement.</p></GlassCard> :
      <ul className="fm-list">
      {!moncashLoading && <li><GlassCard className="fm-row">
        <MethodLogo method={{ name: 'MonCash', color: '#e4002b', logo: methods.find(m => /mon\s*cash/i.test(m.name))?.logo ?? '' }} size={44} />
        <div className="fm-info"><strong><Zap size={14} aria-hidden="true" /> MonCash automatique</strong><small>Paiement en ligne, solde crédité automatiquement · min / max dans Dépôts</small></div>
        <span className="pm-toggle"><button type="button" role="switch" aria-checked={moncash.enabled} aria-label={`MonCash automatique : ${moncash.enabled ? 'actif, cliquer pour désactiver' : 'désactivé, cliquer pour activer'}`} className={`wd-switch ${moncash.enabled ? 'is-on' : ''}`} disabled={busyId === '__moncash'} onClick={toggleMoncash} />
          <small>{moncash.enabled ? 'Actif' : 'Désactivé'}</small></span>
        <div className="fm-actions" />
      </GlassCard></li>}
      {methods.map(m => <li key={m.id}><GlassCard className="fm-row">
        <MethodLogo method={m} size={44} />
        <div className="fm-info"><strong>{m.name}</strong><small>{m.account}{m.agentCode ? ` · code agent ${m.agentCode}` : ''}{m.holder ? ` · ${m.holder}` : ''} · {m.currency}</small></div>
        <span className="pm-toggle"><button type="button" role="switch" aria-checked={m.enabled} aria-label={`${m.name} : ${m.enabled ? 'actif, cliquer pour désactiver' : 'désactivé, cliquer pour activer'}`} className={`wd-switch ${m.enabled ? 'is-on' : ''}`} disabled={busyId === m.id} onClick={() => toggle(m)} />
          <small>{m.enabled ? 'Actif' : 'Désactivé'}</small></span>
        <div className="fm-actions"><button type="button" className="chip" onClick={() => setEditing(m)}><Pencil size={14} aria-hidden="true" /> Modifier</button></div>
      </GlassCard></li>)}</ul>}
    <MoncashCard adminUid={adminUid} />
  </div>
}

function MethodForm({ method, onDone }: { method: PaymentMethod; onDone: () => void }) {
  const [draft, setDraft] = useState(method)
  const [stepsText, setStepsText] = useState(method.steps.join('\n'))
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'error'; text?: string }>({ kind: 'idle' })
  const logoInput = useRef<HTMLInputElement>(null)
  // QR code: the saved image (paymentQr/{id}) and the one chosen now (null = unchanged, '' = removed).
  const savedQr = usePaymentQr(method.id, method.qr)
  const [newQr, setNewQr] = useState<string | null>(null)
  const qrInput = useRef<HTMLInputElement>(null)
  const qrShown = newQr ?? savedQr ?? ''
  const pickQr = async (file: File | undefined) => {
    if (!file) return
    // Sharp enough to be scanned from the screen, under the 500 KB rule.
    try {
      let img = await encodeImage(file, 900, 0.95)
      if (img.length > 480000) img = await encodeImage(file, 700, 0.9)
      if (img.length > 480000) throw new Error('too-big')
      setNewQr(img); setState({ kind: 'idle' })
    } catch { setState({ kind: 'error', text: 'Image du QR code invalide ou trop lourde.' }) }
  }
  const set = <K extends keyof PaymentMethod>(k: K, v: PaymentMethod[K]) => setDraft(d => ({ ...d, [k]: v }))

  const pickLogo = async (file: File | undefined) => {
    if (!file) return
    try { set('logo', await encodeImage(file, 160, 0.9)) } catch { setState({ kind: 'error', text: 'Image de logo invalide.' }) }
  }

  const save = async () => {
    const agentCode = draft.currency === 'HTG' ? draft.agentCode.trim() : ''
    if (agentCode && !/^\d{6}$/.test(agentCode)) { setState({ kind: 'error', text: 'Le code agent doit contenir exactement 6 chiffres.' }); return }
    // A number (or address) is required, except for an agent method that has its agent code.
    if (draft.name.trim().length < 2 || (draft.account.trim().length < 3 && !agentCode)) { setState({ kind: 'error', text: 'Le nom et le numéro / l’adresse (ou le code agent) sont obligatoires.' }); return }
    const videoUrl = draft.videoUrl.trim()
    if (videoUrl && !youtubeId(videoUrl)) { setState({ kind: 'error', text: 'Lien vidéo invalide : collez un lien YouTube (youtube.com/watch?v=…, youtu.be/…, ou /shorts/…).' }); return }
    const steps = stepsText.split('\n').map(l => l.trim().replace(/^\d+[.)-]\s*/, '').slice(0, 200)).filter(Boolean)
    if (steps.length > 8) { setState({ kind: 'error', text: 'Maximum 8 étapes.' }); return }
    const id = draft.id || draft.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || `methode-${Date.now()}`
    const qr = newQr === null ? draft.qr && savedQr !== '' : newQr !== ''
    const { id: _id, ...data } = { ...draft, name: draft.name.trim(), account: draft.account.trim(), holder: draft.holder.trim(), instruction: draft.instruction.trim(), agentCode, subtitle: draft.subtitle.trim().slice(0, 80), videoUrl, steps, qr, qrText: draft.qrText.trim().slice(0, 400) }
    setState({ kind: 'busy' })
    try {
      // The QR image first, then the method (so the site never announces a QR that is not there yet).
      if (newQr) await setDoc(doc(fs(), 'paymentQr', id), { image: newQr })
      await setDoc(doc(fs(), 'paymentMethods', id), data)
      if (newQr === '') await deleteDoc(doc(fs(), 'paymentQr', id)).catch(() => { /* already gone */ })
      onDone()
    } catch { setState({ kind: 'error', text: 'Échec de l’enregistrement.' }) }
  }

  const remove = async () => {
    if (!draft.id || !window.confirm(`Supprimer « ${draft.name} » ? Il ne sera plus proposé aux clients.`)) return
    try { await deleteDoc(doc(fs(), 'paymentMethods', draft.id)); await deleteDoc(doc(fs(), 'paymentQr', draft.id)).catch(() => { /* no QR */ }); onDone() } catch { setState({ kind: 'error', text: 'Échec de la suppression.' }) }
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
      {input(draft.agentCode ? 'Nom sur le compte agent' : 'Nom du titulaire', 'holder', 'Ex. Alexis Messi')}
      {draft.currency === 'HTG' && <div className="field"><label htmlFor="pm-agent">Code agent <span className="optional">(facultatif, 6 chiffres — ex. agent NatCash)</span></label>
        <div className="field-control"><input id="pm-agent" inputMode="numeric" maxLength={6} value={draft.agentCode} placeholder="123456" onChange={e => set('agentCode', e.currentTarget.value.replace(/\D/g, ''))} /></div></div>}
      <div className="fm-row2">
        <div className="field"><label htmlFor="pm-cur">Devise créditée</label>
          <div className="field-control"><select id="pm-cur" className="fm-select" value={draft.currency} onChange={e => set('currency', e.currentTarget.value as PaymentMethod['currency'])}><option value="HTG">HTG (gourdes)</option><option value="USD">USD (dollars)</option></select></div></div>
        <div className="field"><label htmlFor="pm-order">Ordre</label>
          <div className="field-control"><input id="pm-order" type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></div></div>
      </div>
      <div className="field"><label htmlFor="pm-sub">Sous-titre <span className="optional">(facultatif, sous le nom dans la liste)</span></label>
        <div className="field-control"><input id="pm-sub" maxLength={80} value={draft.subtitle} placeholder="Ex. Retrait sur notre code agent NatCash" onChange={e => set('subtitle', e.currentTarget.value)} /></div></div>
      <div className="field"><label htmlFor="pm-video">Lien du tutoriel YouTube <span className="optional">(facultatif)</span></label>
        <div className="field-control"><PlayCircle size={18} className="field-icon" aria-hidden="true" /><input id="pm-video" inputMode="url" maxLength={200} value={draft.videoUrl} placeholder="https://youtu.be/…" onChange={e => set('videoUrl', e.currentTarget.value)} /></div>
        {draft.videoUrl.trim() && <p className={youtubeId(draft.videoUrl) ? 'field-hint' : 'field-error'}>{youtubeId(draft.videoUrl) ? 'Vidéo reconnue : le bouton « Voir la vidéo » sera affiché au client.' : 'Ce lien n’est pas reconnu comme une vidéo YouTube.'}</p>}</div>
      <div className="field"><label htmlFor="pm-steps">Étapes à suivre <span className="optional">(facultatif, une étape par ligne, 8 max)</span></label>
        <textarea id="pm-steps" className="fm-textarea" rows={5} value={stepsText} onChange={e => setStepsText(e.currentTarget.value)} placeholder={'Ouvrez NatCash et choisissez « Retrait via agent » (ou tapez *202#).\nEntrez le code agent {code} et le montant, puis votre code secret.\nFaites une capture du SMS de confirmation.\nRevenez ici et remplissez le formulaire.'} />
        <p className="field-hint">Dans le texte, {'{code}'}, {'{numero}'} et {'{nom}'} sont remplacés automatiquement par le code agent, le numéro et le nom ci-dessus.</p></div>
      <div className="field"><label htmlFor="pm-ins">Instruction affichée au client <span className="optional">(facultatif)</span></label>
        <textarea id="pm-ins" className="fm-textarea" rows={3} maxLength={300} value={draft.instruction} onChange={e => set('instruction', e.currentTarget.value)} placeholder="Ex. Envoyez le montant par transfert MonCash puis gardez le SMS de confirmation." /></div>
      <fieldset className="pm-qr">
        <legend><QrCode size={16} aria-hidden="true" /> QR code <span className="optional">(facultatif)</span></legend>
        <p className="field-hint">Le client le voit sur la page de dépôt et de paiement, et peut le télécharger pour le scanner depuis son application (MonCash, NatCash, Binance…).</p>
        <div className="pm-qr-row">
          <div className="pm-qr-preview">{savedQr === undefined && newQr === null ? <span className="optional">…</span> : qrShown ? <img src={qrShown} alt="QR code" /> : <QrCode size={28} aria-hidden="true" />}</div>
          <div className="gallery-admin-actions">
            <button type="button" className="chip" onClick={() => qrInput.current?.click()}><ImagePlus size={14} aria-hidden="true" /> {qrShown ? 'Changer le QR code' : 'Ajouter un QR code'}</button>
            {qrShown && <button type="button" className="chip chip-danger" onClick={() => setNewQr('')}><Trash2 size={14} aria-hidden="true" /> Retirer</button>}
            <input ref={qrInput} type="file" accept="image/*" hidden onChange={e => { void pickQr(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
          </div>
        </div>
        <div className="field"><label htmlFor="pm-qrtext">Texte d’explication du QR code <span className="optional">(facultatif)</span></label>
          <textarea id="pm-qrtext" className="fm-textarea" rows={3} maxLength={400} value={draft.qrText} onChange={e => set('qrText', e.currentTarget.value)} placeholder="Ex. Ouvrez MonCash, touchez « Scanner », choisissez l’image du QR code téléchargée puis entrez le montant." /></div>
        {newQr !== null && <p className="field-hint">{newQr ? 'Nouveau QR code choisi : il sera publié avec le bouton « Enregistrer ».' : 'Le QR code sera retiré avec le bouton « Enregistrer ».'}</p>}
      </fieldset>
      <label className="check fm-publish"><input type="checkbox" checked={draft.enabled} onChange={e => set('enabled', e.currentTarget.checked)} /><span>{draft.enabled ? 'Actif (proposé aux clients)' : 'Désactivé (masqué)'}</span></label>
      {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
      <div className="gallery-admin-actions">
        <button type="button" className="button button-primary" onClick={save} disabled={state.kind === 'busy'}><Save size={18} aria-hidden="true" /> Enregistrer</button>
        {method.id && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </GlassCard>
  </div>
}
