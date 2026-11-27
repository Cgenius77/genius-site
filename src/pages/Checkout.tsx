import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Copy, Hash, LogIn, MessageCircle, Phone, ShieldCheck, UserPlus, UserRound } from 'lucide-react'
import { formations } from '../data/formations'
import { Field, Stepper } from '../components/forms'
import { GlassCard, whatsapp } from '../components/ui'
import { rememberReturn, useAuth } from '../lib/auth'
import { firebaseReady } from '../lib/firebase'
import { createOrder, formatAmount, methodsWithAccounts, priceOf, useCatalog } from '../lib/store'
import { href, routeParam } from '../router'

const steps = ['Formation', 'Moyen de paiement', 'Paiement', 'Confirmation']

export function Checkout() {
  const formation = formations.find(f => f.id === routeParam())
  if (!formation) return <section className="shell section checkout">
    <GlassCard className="checkout-card"><h1 className="checkout-title">Formation introuvable</h1><p className="auth-subtitle">Cette formation n’existe pas ou n’est plus disponible.</p>
      <a className="button button-primary" href={href('formations')}>Voir les formations</a></GlassCard>
  </section>
  return <CheckoutFlow key={formation.id} formationId={formation.id} />
}

function CheckoutFlow({ formationId }: { formationId: string }) {
  const formation = formations.find(f => f.id === formationId)!
  const { user, profile } = useAuth()
  const catalog = useCatalog()
  const methods = methodsWithAccounts(catalog)
  const amount = priceOf(formation, catalog)
  const price = formatAmount(amount, formation.currency)

  const [step, setStep] = useState(0)
  const [methodId, setMethodId] = useState('')
  const [name, setName] = useState(profile?.fullName ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [orderId, setOrderId] = useState('')
  const method = methods.find(m => m.id === methodId)

  const go = (target: number) => { setStep(target); setErrors({}); window.scrollTo({ top: 0 }) }
  const needsAccount = firebaseReady && !user

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 1 && !method) { setErrors({ method: 'Choisissez un moyen de paiement.' }); return }
    if (step === 2) {
      if (needsAccount) return
      const found: Record<string, string> = {}
      if ((name || profile?.fullName || '').trim().length < 3) found.name = 'Indiquez votre nom complet.'
      if ((phone || profile?.phone || '').replace(/\D/g, '').length < 8) found.phone = 'Numéro de téléphone invalide.'
      setErrors(found)
      if (Object.keys(found).length || !method) return
      if (firebaseReady && user) {
        setBusy(true)
        try {
          const id = await createOrder({
            userId: user.uid, userName: (name || profile?.fullName || '').trim(), userPhone: (phone || profile?.phone || '').trim(), userEmail: user.email ?? '',
            referredBy: profile?.referredBy ?? null, kind: 'formation', itemId: formation.id, itemName: formation.name,
            amount, currency: formation.currency, method: method.name, reference: reference.trim(),
          })
          setOrderId(id)
        } catch {
          setErrors({ form: 'Impossible d’enregistrer votre demande. Vérifiez votre connexion et réessayez.' }); setBusy(false); return
        }
        setBusy(false)
      }
    }
    go(step + 1)
  }

  const copy = async () => {
    if (!method?.account) return
    try { await navigator.clipboard.writeText(method.account); setCopied(true) } catch { setCopied(false) }
  }

  const goAuth = (target: 'connexion' | 'inscription') => { rememberReturn(window.location.hash); window.location.hash = href(target) }
  const notifyMessage = `Bonjour Genius Agency, je viens de payer une formation.\nFormation : ${formation.name}\nMontant : ${price}\nMoyen : ${method?.name ?? ''}\nRéférence : ${reference.trim() || 'à venir'}${orderId ? `\nN° de demande : ${orderId.slice(0, 8).toUpperCase()}` : ''}\nNom : ${(name || profile?.fullName || '').trim()}`

  return <section className="shell section checkout" aria-labelledby="checkout-title">
    <a className="back-link" href={href('formations')}><ArrowLeft size={16} aria-hidden="true" /> Toutes les formations</a>
    <h1 id="checkout-title" className="checkout-title">Inscription à la formation</h1>
    <Stepper steps={steps} current={step} />

    <div className="checkout-grid">
      <GlassCard className="checkout-card">
        <form onSubmit={submit} noValidate className="auth-form">
          {step === 0 && <>
            <h2 className="checkout-step-title">Votre formation</h2>
            <div className="course-line"><span className="tile-icon"><formation.icon aria-hidden="true" /></span><div><strong>{formation.name}</strong><p>{formation.description}</p></div></div>
            <ul className="check-list">
              <li><CheckCircle2 size={17} aria-hidden="true" /> Accès confirmé après vérification du paiement</li>
              <li><CheckCircle2 size={17} aria-hidden="true" /> Accompagnement de l’équipe Genius Agency</li>
              <li><CheckCircle2 size={17} aria-hidden="true" /> Paiement par MonCash, NatCash, USDT ou PayPal</li>
            </ul>
          </>}

          {step === 1 && <>
            <h2 className="checkout-step-title">Choisissez votre moyen de paiement</h2>
            <div className="method-grid" role="radiogroup" aria-label="Moyen de paiement">
              {methods.map(m => <label key={m.id} className={`method ${m.id === methodId ? 'is-active' : ''}`}>
                <input type="radio" name="method" value={m.id} checked={m.id === methodId} onChange={() => { setMethodId(m.id); setErrors({}); setCopied(false) }} />
                <span>{m.name}</span>
              </label>)}
            </div>
            {errors.method && <p className="field-error">{errors.method}</p>}
          </>}

          {step === 2 && method && <>
            <h2 className="checkout-step-title">Effectuez le paiement</h2>
            <div className="pay-box">
              <div className="pay-box-row"><span>Montant</span><strong>{price}</strong></div>
              <div className="pay-box-row"><span>Moyen</span><strong>{method.name}</strong></div>
              <div className="pay-box-row"><span>{method.id === 'usdt' ? 'Adresse' : 'Numéro'}</span>
                {method.account
                  ? <span className="pay-account"><code>{method.account}</code><button type="button" className="chip" onClick={copy}><Copy size={14} aria-hidden="true" />{copied ? 'Copié' : 'Copier'}</button></span>
                  : <span className="optional">Communiqué sur WhatsApp</span>}
              </div>
              {method.holder && <div className="pay-box-row"><span>Titulaire</span><strong>{method.holder}</strong></div>}
              <p className="field-hint">{method.instruction}{amount === null && ' Le montant exact vous sera confirmé sur WhatsApp.'}</p>
            </div>
            {needsAccount
              ? <div className="login-gate">
                  <p><strong>Connectez-vous pour enregistrer votre paiement</strong></p>
                  <p className="field-hint">Votre compte vous permet de suivre la validation et d’accéder à la formation.</p>
                  <div className="form-actions">
                    <button type="button" className="button button-ghost" onClick={() => goAuth('connexion')}><LogIn size={16} aria-hidden="true" /> Connexion</button>
                    <button type="button" className="button button-primary" onClick={() => goAuth('inscription')}><UserPlus size={18} aria-hidden="true" /> Créer un compte</button>
                  </div>
                </div>
              : <>
                  <Field label="Nom complet" name="name" icon={UserRound} autoComplete="name" value={name || profile?.fullName || ''} onChange={e => setName(e.currentTarget.value)} error={errors.name} />
                  <Field label="Téléphone WhatsApp" name="phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" value={phone || profile?.phone || ''} onChange={e => setPhone(e.currentTarget.value)} error={errors.phone} />
                  <Field label="Référence de la transaction" name="reference" icon={Hash} maxLength={80} placeholder="Ex. 1234567890" value={reference} onChange={e => setReference(e.currentTarget.value)} hint="Le numéro reçu par SMS après le paiement. Laissez vide si vous n’avez pas encore payé." />
                </>}
            {errors.form && <p className="form-error" role="alert">{errors.form}</p>}
          </>}

          {step === 3 && method && <div className="done-box">
            <CheckCircle2 size={44} className="done-icon" aria-hidden="true" />
            {orderId ? <>
              <h2 className="checkout-step-title">Demande enregistrée</h2>
              <p className="order-number">N° {orderId.slice(0, 8).toUpperCase()}</p>
              <p className="auth-subtitle">Notre équipe vérifie votre paiement. Votre formation apparaîtra dans votre compte dès la validation.</p>
              <a className="button button-primary button-block" href={href('compte')}>Suivre ma demande</a>
              <a className="button button-ghost button-block" href={whatsapp(notifyMessage)}><MessageCircle size={18} aria-hidden="true" /> Prévenir l’équipe sur WhatsApp</a>
            </> : <>
              <h2 className="checkout-step-title">Dernière étape : envoyez votre demande</h2>
              <p className="auth-subtitle">Envoyez le récapitulatif sur WhatsApp. Notre équipe vérifie votre paiement et active votre accès.</p>
              <a className="button button-primary button-block" href={whatsapp(notifyMessage)}><MessageCircle size={18} aria-hidden="true" /> Envoyer sur WhatsApp</a>
            </>}
          </div>}

          {step < 3 && !(step === 2 && needsAccount) && <div className="form-actions">
            {step > 0 && <button type="button" className="button button-ghost" onClick={() => go(step - 1)} aria-label="Étape précédente"><ArrowLeft size={16} aria-hidden="true" /> Retour</button>}
            <button type="submit" className="button button-primary" disabled={busy}>{step === 2 ? (busy ? 'Envoi…' : 'Valider') : 'Continuer'} {!busy && <ArrowRight size={18} aria-hidden="true" />}</button>
          </div>}
          {step === 2 && needsAccount && <button type="button" className="button button-ghost" onClick={() => go(1)}><ArrowLeft size={16} aria-hidden="true" /> Retour</button>}
        </form>
      </GlassCard>

      <aside className="checkout-summary glass">
        <p className="eyebrow">RÉCAPITULATIF</p>
        <div className="pay-box-row"><span>Formation</span><strong>{formation.name}</strong></div>
        {method && <div className="pay-box-row"><span>Paiement</span><strong>{method.name}</strong></div>}
        <div className="pay-box-row total"><span>Total</span><strong>{price}</strong></div>
        <p className="secure-note"><ShieldCheck size={15} aria-hidden="true" /> Votre accès est activé après vérification du paiement.</p>
      </aside>
    </div>
  </section>
}
