import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Banknote, CheckCircle2, Copy, Hash, ImagePlus, ShieldCheck, X, Zap } from 'lucide-react'
import { Field, Stepper } from '../components/forms'
import { AgentCodeRow } from '../components/agent-code'
import { MethodGuide, MethodQr, VideoButton } from '../components/method-guide'
import { GlassCard } from '../components/ui'
import { MethodLogo } from '../components/method-logo'
import { rememberReturn, useAuth } from '../lib/auth'
import { formatMoney } from '../lib/account'
import { createDeposit, MAX_DEPOSIT, usePaymentMethods } from '../lib/payments'
import { startMoncashDeposit, useMoncashSettings } from '../lib/moncash'
import { missingAmount, planLink, readPlan } from '../lib/recharge-plan'
import { href, navigate } from '../router'

const steps = ['Moyen de paiement', 'Paiement et preuve', 'Confirmation']
// Pseudo-method: MonCash paid online, checked and credited automatically by the server.
const MONCASH_AUTO = '__moncash'

const moncashError = (e: unknown) => {
  const err = e as Error & { data?: { min?: number; max?: number } }
  if (err?.message === 'amount' && err.data?.min) return `Montant entre ${formatMoney(err.data.min, 'HTG')} et ${formatMoney(err.data.max ?? 0, 'HTG')}.`
  if (err?.message === 'disabled') return 'Le paiement MonCash automatique est momentanément indisponible.'
  if (err?.message === 'too-many') return 'Trop de paiements commencés. Réessayez dans quelques minutes.'
  if (err?.message === 'email-not-verified') return 'Vérifiez d’abord votre adresse e-mail (Mon compte, Sécurité, « Vérifier »).'
  return 'Impossible d’ouvrir le paiement MonCash. Vérifiez votre connexion et réessayez.'
}

const depositError = (e: unknown) => {
  const m = (e as Error)?.message
  if (m === 'not-an-image') return 'Le fichier de preuve doit être une image (capture d’écran ou photo).'
  if (m === 'too-large') return 'Image de preuve trop lourde. Essayez une capture d’écran.'
  return 'Impossible d’envoyer votre demande. Vérifiez votre connexion et réessayez.'
}

export function Deposit() {
  const { user, profile, loading } = useAuth()
  const { methods, loading: methodsLoading } = usePaymentMethods()
  const { settings: moncash, loading: moncashLoading } = useMoncashSettings()
  const [step, setStep] = useState(0)
  const [methodId, setMethodId] = useState('')
  // Coming from the calculator of a recharge page (/depot?montant=2190): amount missing, still editable.
  const [wanted] = useState(missingAmount)
  const [plan] = useState(() => wanted ? readPlan() : null)
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [proof, setProof] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [copied, setCopied] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [depositId, setDepositId] = useState('')
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const method = methods.find(m => m.id === methodId)
  const isAuto = methodId === MONCASH_AUTO && moncash.enabled
  // Logo of the MonCash payment method set in the admin, if there is one.
  const moncashLogo = { name: 'MonCash', color: '#e4002b', logo: methods.find(m => /mon\s*cash/i.test(m.name))?.logo ?? '' }

  // The missing amount is in gourdes: methods credited in dollars are not prefilled. MonCash has a minimum.
  const prefill = (currency: 'HTG' | 'USD', min = 0) => { if (wanted) setAmount(currency === 'HTG' ? String(Math.max(wanted, min)) : '') }

  if (loading) return <section className="shell section"><p className="optional">Chargement…</p></section>
  if (!user) return <section className="shell section checkout"><GlassCard className="checkout-card done-box">
    <h1 className="checkout-title">Connectez-vous pour déposer</h1>
    <button type="button" className="button button-primary" onClick={() => { rememberReturn(window.location.pathname + window.location.search); navigate(href('connexion')) }}>Se connecter</button>
  </GlassCard></section>

  const go = (target: number) => { setStep(target); setErrors({}); window.scrollTo({ top: 0 }) }

  const pickProof = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { setErrors({ proof: 'Choisissez une image (capture d’écran ou photo).' }); return }
    setProof(file); setPreview(URL.createObjectURL(file)); setErrors(e => ({ ...e, proof: '' }))
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 0) { if (!method && !isAuto) { setErrors({ method: 'Choisissez un moyen de paiement.' }); return } go(1); return }
    if (isAuto) {
      const value = Number(amount.replace(',', '.'))
      if (!Number.isInteger(value) || value < moncash.min || value > moncash.max) {
        setErrors({ amount: `Montant en gourdes, sans centimes, entre ${formatMoney(moncash.min, 'HTG')} et ${formatMoney(moncash.max, 'HTG')}.` }); return
      }
      setErrors({}); setBusy(true)
      // On success the browser leaves for the MonCash page; busy stays on.
      try { await startMoncashDeposit(value) } catch (e) { setErrors({ form: moncashError(e) }); setBusy(false) }
      return
    }
    if (!method) return
    const value = Number(amount.replace(',', '.'))
    const found: Record<string, string> = {}
    if (!Number.isFinite(value) || value <= 0) found.amount = 'Indiquez le montant envoyé.'
    else if (value > MAX_DEPOSIT[method.currency]) found.amount = `Montant maximum : ${formatMoney(MAX_DEPOSIT[method.currency], method.currency)}.`
    if (reference.trim().length < 4) found.reference = 'Indiquez l’ID (numéro) de la transaction.'
    if (!proof) found.proof = 'Ajoutez la capture d’écran de votre paiement.'
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      const id = await createDeposit({ uid: user.uid, name: profile?.fullName || user.displayName || '', email: user.email ?? '', method, amount: value, reference, proof })
      setDepositId(id); go(2)
    } catch (e) { setErrors({ form: depositError(e) }) }
    finally { setBusy(false) }
  }

  const copy = async () => {
    if (!method?.account) return
    try { await navigator.clipboard.writeText(method.account); setCopied(true) } catch { setCopied(false) }
  }

  return <section className="shell section checkout" aria-labelledby="deposit-title">
    <a className="back-link" href={href('compte')}><ArrowLeft size={16} aria-hidden="true" /> Mon compte</a>
    <h1 id="deposit-title" className="checkout-title">Déposer de l’argent</h1>
    <Stepper steps={steps} current={step} />
    <GlassCard className="checkout-card deposit-card">
      <form onSubmit={submit} noValidate className="auth-form">
        {step === 0 && <>
          <h2 className="checkout-step-title">Choisissez comment vous envoyez l’argent</h2>
          {wanted && <p className="form-note">Il vous manque {formatMoney(wanted, 'HTG')}{plan ? ` pour votre recharge ${plan.service}` : ''}. Le montant sera déjà rempli avec un moyen de paiement en gourdes.</p>}
          {methodsLoading || moncashLoading ? <p className="optional">Chargement…</p> : methods.length === 0 && !moncash.enabled ? <p className="optional">Aucun moyen de dépôt disponible pour le moment.</p> :
            <div className="deposit-methods" role="radiogroup" aria-label="Moyen de paiement">
              {moncash.enabled && <label className={`deposit-method is-auto ${isAuto ? 'is-active' : ''}`}>
                <input type="radio" name="method" value={MONCASH_AUTO} checked={isAuto} onChange={() => { setMethodId(MONCASH_AUTO); setErrors({}); prefill('HTG', moncash.min) }} />
                <MethodLogo method={moncashLogo} size={44} />
                <span className="deposit-method-text"><strong>MonCash <span className="auto-badge"><Zap size={12} aria-hidden="true" /> Automatique</span></strong><small>Payez en ligne, solde (HTG) crédité tout de suite</small></span>
              </label>}
              {methods.map(m => <label key={m.id} className={`deposit-method ${m.id === methodId ? 'is-active' : ''}`}>
                <input type="radio" name="method" value={m.id} checked={m.id === methodId} onChange={() => { setMethodId(m.id); setErrors({}); setCopied(false); prefill(m.currency) }} />
                <MethodLogo method={m} size={44} />
                <span className="deposit-method-text"><strong>{m.name}</strong><small>{m.subtitle || `Crédité en ${m.currency === 'USD' ? 'dollars (USD)' : 'gourdes (HTG)'}`}</small>
                  <VideoButton method={m} compact /></span>
              </label>)}
            </div>}
          {errors.method && <p className="field-error">{errors.method}</p>}
        </>}

        {step === 1 && isAuto && <>
          <div className="deposit-head"><MethodLogo method={moncashLogo} size={44} /><div><h2 className="checkout-step-title">MonCash automatique</h2><small className="optional">Vous allez payer sur la page sécurisée de MonCash.</small></div></div>
          <Field label="Montant à déposer (HTG)" name="amount" icon={Banknote} type="number" inputMode="numeric" min={moncash.min} max={moncash.max} step={1} value={amount} onChange={e => setAmount(e.currentTarget.value)} error={errors.amount} hint={`Entre ${formatMoney(moncash.min, 'HTG')} et ${formatMoney(moncash.max, 'HTG')}.`} />
          <ol className="moncash-steps">
            <li>Cliquez sur « Payer avec MonCash ».</li>
            <li>Sur la page MonCash, entrez votre numéro et confirmez le paiement.</li>
            <li>Vous revenez ici et votre solde est crédité automatiquement.</li>
          </ol>
          <p className="form-note"><ShieldCheck size={15} aria-hidden="true" /> Chaque paiement est vérifié directement auprès de MonCash.</p>
          {errors.form && <p className="form-error" role="alert">{errors.form}</p>}
        </>}

        {step === 1 && method && <>
          <div className="deposit-head"><MethodLogo method={method} size={44} /><div><h2 className="checkout-step-title">{method.name}</h2><small className="optional">{method.subtitle || 'Envoyez le montant, puis renseignez les informations ci-dessous.'}</small></div></div>
          <MethodGuide method={method} />
          <MethodQr method={method} />
          <div className="pay-box">
            {method.account && <div className="pay-box-row"><span>{method.currency === 'USD' ? 'Adresse' : 'Numéro'}</span>
              <span className="pay-account"><code>{method.account}</code><button type="button" className="chip" onClick={copy}><Copy size={14} aria-hidden="true" />{copied ? 'Copié' : 'Copier'}</button></span></div>}
            <AgentCodeRow code={method.agentCode} />
            {method.holder && <div className="pay-box-row"><span>{method.agentCode ? 'Nom' : 'Titulaire'}</span><strong>{method.holder}</strong></div>}
            {method.instruction && <p className="field-hint">{method.instruction}</p>}
          </div>
          <Field label={`Montant envoyé (${method.currency})`} name="amount" icon={Banknote} type="number" inputMode="decimal" min={0} step="any" value={amount} onChange={e => setAmount(e.currentTarget.value)} error={errors.amount} />
          <Field label="ID de la transaction" name="reference" icon={Hash} maxLength={100} placeholder={method.currency === 'USD' ? 'Hash de la transaction (TxID)' : 'Numéro reçu par SMS'} value={reference} onChange={e => setReference(e.currentTarget.value)} error={errors.reference} />
          <div className={`field ${errors.proof ? 'has-error' : ''}`}>
            <label htmlFor="proof">Preuve de paiement (capture d’écran)</label>
            {preview
              ? <div className="proof-preview"><img src={preview} alt="Preuve de paiement choisie" /><button type="button" className="icon-button" onClick={() => { setProof(null); setPreview('') }} aria-label="Retirer l’image"><X size={16} /></button></div>
              : <label className="proof-drop" htmlFor="proof"><ImagePlus size={24} aria-hidden="true" /><span>Ajouter une image</span><small>Capture d’écran du SMS ou de l’application</small></label>}
            <input id="proof" type="file" accept="image/*" hidden onChange={e => { pickProof(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
            {errors.proof && <p className="field-error">{errors.proof}</p>}
          </div>
          <p className="form-note"><ShieldCheck size={15} aria-hidden="true" /> Notre équipe vérifie la preuve puis crédite votre solde.</p>
          {errors.form && <p className="form-error" role="alert">{errors.form}</p>}
        </>}

        {step === 2 && method && <div className="done-box">
          <CheckCircle2 size={44} className="done-icon" aria-hidden="true" />
          <h2 className="checkout-step-title">Demande de dépôt envoyée</h2>
          <p className="order-number">N° {depositId.slice(0, 8).toUpperCase()}</p>
          <p className="auth-subtitle">Dépôt de {formatMoney(Number(amount.replace(',', '.')), method.currency)} par {method.name}. Votre solde sera crédité dès la vérification par notre équipe.</p>
          {plan && <a className="button button-primary button-block" href={planLink(plan)}>Retour à la recharge {plan.service}</a>}
          <a className={`button ${plan ? 'button-ghost' : 'button-primary'} button-block`} href={href('compte')}>Retour à mon compte</a>
        </div>}

        {step < 2 && <div className="form-actions">
          {step > 0 && <button type="button" className="button button-ghost" onClick={() => go(step - 1)} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Retour</button>}
          <button type="submit" className="button button-primary" disabled={busy || (step === 0 && methods.length === 0 && !moncash.enabled)}>{step === 1 ? (isAuto ? (busy ? 'Ouverture de MonCash…' : 'Payer avec MonCash') : busy ? 'Envoi…' : 'Envoyer la demande') : 'Continuer'} {!busy && <ArrowRight size={18} aria-hidden="true" />}</button>
        </div>}
      </form>
    </GlassCard>
  </section>
}
