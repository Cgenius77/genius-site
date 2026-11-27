import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Copy, Hash, MessageCircle, Phone, ShieldCheck, UserRound } from 'lucide-react'
import { formations, formatPrice } from '../data/formations'
import { paymentMethods } from '../data/payments'
import { Field, Stepper } from '../components/forms'
import { GlassCard, whatsapp } from '../components/ui'
import { useAuth } from '../lib/auth'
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
  const { profile } = useAuth()
  const [step, setStep] = useState(0)
  const [methodId, setMethodId] = useState('')
  const [name, setName] = useState(profile?.fullName ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  const method = paymentMethods.find(m => m.id === methodId)
  const price = formatPrice(formation)

  const message = `Bonjour Genius Agency, je souhaite m’inscrire à une formation.\nFormation : ${formation.name}\nPrix : ${price}\nMoyen de paiement : ${method?.name ?? ''}\nRéférence de paiement : ${reference.trim() || 'Paiement pas encore effectué'}\nNom : ${name.trim()}\nTéléphone : ${phone.trim()}`

  const go = (target: number) => { setStep(target); setErrors({}); window.scrollTo({ top: 0 }) }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 1 && !method) { setErrors({ method: 'Choisissez un moyen de paiement.' }); return }
    if (step === 2) {
      const found: Record<string, string> = {}
      if (name.trim().length < 3) found.name = 'Indiquez votre nom complet.'
      if (phone.replace(/\D/g, '').length < 8) found.phone = 'Numéro de téléphone invalide.'
      setErrors(found)
      if (Object.keys(found).length) return
    }
    go(step + 1)
  }

  const copy = async () => {
    if (!method?.account) return
    try { await navigator.clipboard.writeText(method.account); setCopied(true) } catch { setCopied(false) }
  }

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
              {paymentMethods.map(m => <label key={m.id} className={`method ${m.id === methodId ? 'is-active' : ''}`}>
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
              <p className="field-hint">{method.instruction}{formation.price === null && ' Le montant exact vous sera confirmé sur WhatsApp.'}</p>
            </div>
            <Field label="Nom complet" name="name" icon={UserRound} autoComplete="name" value={name} onChange={e => setName(e.currentTarget.value)} error={errors.name} />
            <Field label="Téléphone WhatsApp" name="phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.currentTarget.value)} error={errors.phone} />
            <Field label="Référence de la transaction" name="reference" icon={Hash} maxLength={80} placeholder="Ex. 1234567890" value={reference} onChange={e => setReference(e.currentTarget.value)} hint="Laissez vide si vous n’avez pas encore payé." />
          </>}

          {step === 3 && method && <div className="done-box">
            <CheckCircle2 size={44} className="done-icon" aria-hidden="true" />
            <h2 className="checkout-step-title">Dernière étape : envoyez votre demande</h2>
            <p className="auth-subtitle">Envoyez le récapitulatif sur WhatsApp. Notre équipe vérifie votre paiement et active votre accès.</p>
            <a className="button button-primary button-block" href={whatsapp(message)}><MessageCircle size={18} aria-hidden="true" /> Envoyer sur WhatsApp</a>
          </div>}

          {step < 3 && <div className="form-actions">
            {step > 0 && <button type="button" className="button button-ghost" onClick={() => go(step - 1)} aria-label="Étape précédente"><ArrowLeft size={16} aria-hidden="true" /> Retour</button>}
            <button type="submit" className="button button-primary">{step === 2 ? 'Valider' : 'Continuer'} <ArrowRight size={18} aria-hidden="true" /></button>
          </div>}
          {step === 3 && <button type="button" className="button button-ghost" onClick={() => go(2)}><ArrowLeft size={18} aria-hidden="true" /> Modifier</button>}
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
