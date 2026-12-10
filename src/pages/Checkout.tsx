import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Copy, Hash, Info, LogIn, MessageCircle, Phone, PlayCircle, ShieldCheck, UserPlus, UserRound, Wallet } from 'lucide-react'
import { Field, Stepper } from '../components/forms'
import { AgentCodeRow } from '../components/agent-code'
import { MethodGuide, MethodQr } from '../components/method-guide'
import { GlassCard, whatsapp } from '../components/ui'
import { rememberReturn, useAuth } from '../lib/auth'
import { firebaseReady } from '../lib/firebase'
import { formatMoney, useWallet } from '../lib/account'
import { discountPercent, effectivePrice, formatPrice, isPromoActive, payWithWallet, useEnrollmentStatus, useFormation } from '../lib/formations'
import type { Formation } from '../lib/formations'
import { createOrder, useMyOrders } from '../lib/store'
import { usePaymentMethods } from '../lib/payments'
import { MethodLogo } from '../components/method-logo'
import { href, navigate, routeParam } from '../router'

const steps = ['Récapitulatif', 'Moyen de paiement', 'Paiement', 'Confirmation']
const WALLET = 'wallet'

export function Checkout() {
  const { formation, loading } = useFormation(routeParam())
  if (loading) return <section className="shell section checkout"><p className="optional">Chargement…</p></section>
  if (!formation) return <section className="shell section checkout">
    <GlassCard className="checkout-card"><h1 className="checkout-title">Formation introuvable</h1><p className="auth-subtitle">Cette formation n’existe pas ou n’est plus disponible.</p>
      <a className="button button-primary" href={href('formations')}>Voir les formations</a></GlassCard>
  </section>
  return <CheckoutFlow key={formation.id} formation={formation} />
}

// Clear messages for every known failure. "permission-denied" = the security rules refused the
// operation, most often because the price or the promotion changed while the page was open.
const payError = (e: unknown, wallet: boolean) => {
  const m = (e as Error)?.message
  const code = (e as { code?: string })?.code
  if (m === 'insufficient-funds') return 'Solde insuffisant pour cette formation. Rechargez votre solde ou choisissez un autre moyen de paiement.'
  if (m === 'already-enrolled') return 'Vous êtes déjà inscrit à cette formation : aucun paiement n’a été effectué.'
  if (m === 'no-price') return 'Le prix de cette formation n’est pas encore fixé : elle ne peut pas encore être achetée.'
  if (code === 'permission-denied') return 'Le prix de cette formation vient de changer ou l’offre est terminée. Rechargez la page pour voir le prix à jour, puis réessayez. Aucun montant n’a été débité.'
  if (code === 'unavailable' || code === 'deadline-exceeded') return 'Connexion Internet instable. Vérifiez votre connexion et réessayez : aucun montant n’a été débité.'
  return wallet ? 'Le paiement n’a pas pu être effectué. Aucun montant n’a été débité. Réessayez dans un instant.' : 'Impossible d’enregistrer votre demande. Vérifiez votre connexion et réessayez.'
}

// Initial price, discount and final amount, always in the formation's currency.
function PriceBreakdown({ formation }: { formation: Formation }) {
  const final = effectivePrice(formation)
  const promo = isPromoActive(formation)
  return <div className="price-breakdown">
    {promo && formation.price !== null && <>
      <div className="pay-box-row"><span>Prix initial</span><strong>{formatPrice(formation.price, formation.currency)}</strong></div>
      <div className="pay-box-row is-discount"><span>Réduction{formation.promoLabel ? ` · ${formation.promoLabel}` : ''} (−{discountPercent(formation)} %)</span><strong>− {formatPrice(formation.price - (final ?? 0), formation.currency)}</strong></div>
    </>}
    <div className="pay-box-row total"><span>Montant à payer</span><strong>{formatPrice(final, formation.currency)}</strong></div>
    <p className="field-hint">Devise : {formation.currency === 'HTG' ? 'gourdes (HTG)' : 'dollars (USD)'}</p>
  </div>
}

function CheckoutFlow({ formation }: { formation: Formation }) {
  const { user, profile } = useAuth()
  const wallet = useWallet(user?.uid)
  const status = useEnrollmentStatus(user?.uid, formation.id)
  const enrolled = status === 'active'
  const { orders } = useMyOrders(user?.uid)
  const { methods } = usePaymentMethods()
  const charged = effectivePrice(formation)
  const price = formatPrice(charged, formation.currency)
  const payable = charged !== null && charged > 0
  const balance = wallet ? (formation.currency === 'USD' ? wallet.usd : wallet.htg) : 0
  const enough = payable && balance >= (charged ?? 0)

  const [step, setStep] = useState(0)
  const [methodId, setMethodId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ orderId: string; paid: boolean } | null>(null)
  const method = methods.find(m => m.id === methodId)
  const isWallet = methodId === WALLET
  const needsAccount = firebaseReady && !user
  const fullName = (name || profile?.fullName || '').trim()
  const phoneValue = (phone || profile?.phone || '').trim()

  const go = (target: number) => { setStep(target); setErrors({}); window.scrollTo({ top: 0 }) }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 1 && !methodId) { setErrors({ method: 'Choisissez un moyen de paiement.' }); return }
    if (step === 2) {
      if (needsAccount || !user) return
      setBusy(true); setErrors({})
      try {
        if (isWallet) {
          const orderId = await payWithWallet({ uid: user.uid, email: user.email ?? '', name: fullName, phone: phoneValue, referredBy: profile?.referredBy ?? null, formation })
          setResult({ orderId, paid: true })
        } else {
          const found: Record<string, string> = {}
          if (fullName.length < 3) found.name = 'Indiquez votre nom complet.'
          if (phoneValue.replace(/\D/g, '').length < 8) found.phone = 'Numéro de téléphone invalide.'
          if (Object.keys(found).length || !method) { setErrors(found); setBusy(false); return }
          const orderId = await createOrder({
            userId: user.uid, userName: fullName, userPhone: phoneValue, userEmail: user.email ?? '', referredBy: profile?.referredBy ?? null,
            kind: 'formation', itemId: formation.id, itemName: formation.title, amount: charged, currency: formation.currency, method: method.name, reference: reference.trim(),
          })
          setResult({ orderId, paid: false })
        }
      } catch (e) {
        setErrors({ form: payError(e, isWallet) }); setBusy(false); return
      }
      setBusy(false)
    }
    go(step + 1)
  }

  const copy = async () => {
    if (!method?.account) return
    try { await navigator.clipboard.writeText(method.account); setCopied(true) } catch { setCopied(false) }
  }
  const goAuth = (target: 'connexion' | 'inscription') => { rememberReturn(window.location.pathname); navigate(href(target)) }
  const notifyMessage = `Bonjour Genius Agency, je viens de payer une formation.\nFormation : ${formation.title}\nMontant : ${price}\nMoyen : ${method?.name ?? ''}\nRéférence : ${reference.trim() || 'à venir'}${result ? `\nN° de demande : ${result.orderId.slice(0, 8).toUpperCase()}` : ''}\nNom : ${fullName}`

  // A request already waiting for validation: no second payment for the same formation.
  const pending = orders?.find(o => o.kind === 'formation' && o.itemId === formation.id && o.status === 'pending')

  if (status === 'suspended' && !result) return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><Info size={40} className="lock-icon" aria-hidden="true" />
      <h1 className="checkout-title">Accès suspendu</h1>
      <p className="auth-subtitle">Vous avez déjà acheté « {formation.title} », mais votre accès est suspendu pour le moment. Inutile de payer à nouveau : contactez notre équipe.</p>
      <a className="button button-primary" href={whatsapp(`Bonjour Genius Agency, mon accès à la formation « ${formation.title} » est suspendu. Pouvez-vous m’aider ?`)}><MessageCircle size={18} aria-hidden="true" /> Écrire sur WhatsApp</a></GlassCard>
  </section>

  if (!payable) return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><Info size={40} className="lock-icon" aria-hidden="true" />
      <h1 className="checkout-title">{charged === 0 ? 'Formation gratuite' : 'Prix pas encore fixé'}</h1>
      <p className="auth-subtitle">{charged === 0 ? `L’accès à « ${formation.title} » est accordé par notre équipe. Écrivez-nous pour le demander.` : `« ${formation.title} » ne peut pas encore être achetée en ligne. Écrivez-nous pour être informé dès son ouverture.`}</p>
      <a className="button button-primary" href={whatsapp(`Bonjour Genius Agency, je suis intéressé par la formation « ${formation.title} ».`)}><MessageCircle size={18} aria-hidden="true" /> Écrire sur WhatsApp</a>
      <a className="button button-ghost" href={`/formation/${formation.id}`}><ArrowLeft size={16} aria-hidden="true" /> Retour à la formation</a></GlassCard>
  </section>

  if (pending && !result && !enrolled) return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><Clock size={40} className="lock-icon" aria-hidden="true" />
      <h1 className="checkout-title">Demande déjà en cours</h1>
      <p className="order-number">N° {pending.id.slice(0, 8).toUpperCase()}</p>
      <p className="auth-subtitle">Votre paiement pour « {formation.title} » ({pending.method}) est en cours de vérification. Inutile de payer une deuxième fois : l’accès sera activé dès la validation.</p>
      <a className="button button-primary" href={href('compte')}>Suivre ma demande</a>
      <a className="button button-ghost" href={whatsapp(`Bonjour Genius Agency, je voudrais des nouvelles de ma demande N° ${pending.id.slice(0, 8).toUpperCase()} pour la formation « ${formation.title} ».`)}><MessageCircle size={18} aria-hidden="true" /> Écrire sur WhatsApp</a></GlassCard>
  </section>

  if (enrolled && !result) return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><CheckCircle2 size={44} className="done-icon" aria-hidden="true" />
      <h1 className="checkout-title">Vous êtes déjà inscrit</h1><p className="auth-subtitle">Votre accès à « {formation.title} » est actif.</p>
      <a className="button button-primary" href={`/cours/${formation.id}`}><PlayCircle size={18} aria-hidden="true" /> Accéder à la formation</a></GlassCard>
  </section>

  return <section className="shell section checkout" aria-labelledby="checkout-title">
    <a className="back-link" href={`/formation/${formation.id}`}><ArrowLeft size={16} aria-hidden="true" /> Retour à la formation</a>
    <h1 id="checkout-title" className="checkout-title">Inscription à la formation</h1>
    <Stepper steps={steps} current={step} />

    <div className="checkout-grid">
      <GlassCard className="checkout-card">
        <form onSubmit={submit} noValidate className="auth-form">
          {step === 0 && <>
            <h2 className="checkout-step-title">Votre formation</h2>
            <div className="course-line">{formation.thumb ? <img className="course-line-img" src={formation.thumb} alt="" /> : null}<div><strong>{formation.title}</strong><p>{formation.short}</p></div></div>
            <PriceBreakdown formation={formation} />
            {formation.learn.length > 0 && <ul className="check-list">{formation.learn.slice(0, 4).map(item => <li key={item}><CheckCircle2 size={17} aria-hidden="true" /> {item}</li>)}</ul>}
            <ul className="check-list">
              <li><CheckCircle2 size={17} aria-hidden="true" /> Accès immédiat en cas de paiement avec votre solde</li>
              <li><CheckCircle2 size={17} aria-hidden="true" /> Cours disponibles depuis votre compte</li>
            </ul>
          </>}

          {step === 1 && <>
            <h2 className="checkout-step-title">Choisissez votre moyen de paiement</h2>
            <div className="method-grid" role="radiogroup" aria-label="Moyen de paiement">
              {payable && <label className={`method method-wallet ${isWallet ? 'is-active' : ''}`}>
                <input type="radio" name="method" value={WALLET} checked={isWallet} onChange={() => { setMethodId(WALLET); setErrors({}) }} />
                <span><Wallet size={16} aria-hidden="true" /> Mon solde</span>
                {user && wallet && <small>{formatMoney(balance, formation.currency)}</small>}
              </label>}
              {methods.map(m => <label key={m.id} className={`method ${m.id === methodId ? 'is-active' : ''}`}>
                <input type="radio" name="method" value={m.id} checked={m.id === methodId} onChange={() => { setMethodId(m.id); setErrors({}); setCopied(false) }} />
                <MethodLogo method={m} size={24} /><span>{m.name}</span>
              </label>)}
            </div>
            {errors.method && <p className="field-error">{errors.method}</p>}
          </>}

          {step === 2 && needsAccount && <div className="login-gate">
            <p><strong>Connectez-vous pour payer</strong></p>
            <p className="field-hint">Votre compte vous permet de payer avec votre solde, de suivre la validation et d’accéder aux cours.</p>
            <div className="form-actions">
              <button type="button" className="button button-ghost" onClick={() => goAuth('connexion')}><LogIn size={16} aria-hidden="true" /> Connexion</button>
              <button type="button" className="button button-primary" onClick={() => goAuth('inscription')}><UserPlus size={18} aria-hidden="true" /> Créer un compte</button>
            </div>
          </div>}

          {step === 2 && !needsAccount && isWallet && <>
            <h2 className="checkout-step-title">Payer avec mon solde</h2>
            <div className="pay-box">
              <div className="pay-box-row"><span>Solde actuel</span><strong>{wallet ? formatMoney(balance, formation.currency) : '…'}</strong></div>
              <div className="pay-box-row"><span>Prix de la formation</span><strong>− {price}</strong></div>
              <div className="pay-box-row total"><span>Solde après paiement</span><strong className={enough ? '' : 'is-negative'}>{wallet ? formatMoney(balance - (charged ?? 0), formation.currency) : '…'}</strong></div>
            </div>
            {wallet && !enough && <div className="form-error" role="alert">Solde insuffisant. Choisissez un autre moyen de paiement ou <a className="inline-link" href={whatsapp(`Bonjour Genius Agency, je souhaite recharger mon solde pour la formation « ${formation.title} ».`)}>rechargez votre solde sur WhatsApp</a>.</div>}
            <p className="form-note"><ShieldCheck size={15} aria-hidden="true" /> Le montant est débité immédiatement et votre accès est activé tout de suite.</p>
          </>}

          {step === 2 && !needsAccount && method && <>
            <h2 className="checkout-step-title">Effectuez le paiement</h2>
            <MethodGuide method={method} />
          <MethodQr method={method} />
            <div className="pay-box">
              <div className="pay-box-row"><span>Montant</span><strong>{price}</strong></div>
              <div className="pay-box-row"><span>Moyen</span><strong>{method.name}</strong></div>
              {(method.account || !method.agentCode) && <div className="pay-box-row"><span>{method.currency === 'USD' ? 'Adresse' : 'Numéro'}</span>
                {method.account
                  ? <span className="pay-account"><code>{method.account}</code><button type="button" className="chip" onClick={copy}><Copy size={14} aria-hidden="true" />{copied ? 'Copié' : 'Copier'}</button></span>
                  : <span className="optional">Communiqué sur WhatsApp</span>}
              </div>}
              <AgentCodeRow code={method.agentCode} />
              {method.holder && <div className="pay-box-row"><span>{method.agentCode ? 'Nom' : 'Titulaire'}</span><strong>{method.holder}</strong></div>}
              <p className="field-hint">{method.instruction}{method.currency !== formation.currency && charged !== null && ` Le prix est en ${formation.currency} : l’équivalent en ${method.currency} vous sera confirmé sur WhatsApp.`}</p>
            </div>
            <Field label="Nom complet" name="name" icon={UserRound} autoComplete="name" value={name || profile?.fullName || ''} onChange={e => setName(e.currentTarget.value)} error={errors.name} />
            <Field label="Téléphone WhatsApp" name="phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" value={phone || profile?.phone || ''} onChange={e => setPhone(e.currentTarget.value)} error={errors.phone} />
            <Field label="Référence de la transaction" name="reference" icon={Hash} maxLength={80} placeholder="Ex. 1234567890" value={reference} onChange={e => setReference(e.currentTarget.value)} hint="Le numéro reçu par SMS après le paiement. Laissez vide si vous n’avez pas encore payé." />
          </>}
          {errors.form && <p className="form-error" role="alert">{errors.form}</p>}

          {step === 3 && result && <div className="done-box">
            <CheckCircle2 size={44} className="done-icon" aria-hidden="true" />
            {result.paid ? <>
              <h2 className="checkout-step-title">Paiement réussi</h2>
              <p className="order-number">N° {result.orderId.slice(0, 8).toUpperCase()}</p>
              <p className="auth-subtitle">Votre accès à « {formation.title} » est activé. Bonne formation !</p>
              <a className="button button-primary button-block" href={`/cours/${formation.id}`}><PlayCircle size={18} aria-hidden="true" /> Commencer la formation</a>
            </> : <>
              <h2 className="checkout-step-title">Demande enregistrée</h2>
              <p className="order-number">N° {result.orderId.slice(0, 8).toUpperCase()}</p>
              {enrolled ? <>
                <p className="auth-subtitle">Votre paiement a été validé : votre accès à « {formation.title} » est activé.</p>
                <a className="button button-primary button-block" href={`/cours/${formation.id}`}><PlayCircle size={18} aria-hidden="true" /> Accéder à la formation</a>
              </> : <>
                <p className="auth-subtitle">Notre équipe vérifie votre paiement. Cette page se met à jour toute seule : le bouton d’accès apparaîtra ici et dans votre compte dès la validation.</p>
                <a className="button button-primary button-block" href={href('compte')}>Suivre ma demande</a>
              </>}
              <a className="button button-ghost button-block" href={whatsapp(notifyMessage)}><MessageCircle size={18} aria-hidden="true" /> Prévenir l’équipe sur WhatsApp</a>
            </>}
          </div>}

          {step < 3 && !(step === 2 && needsAccount) && <div className="form-actions">
            {step > 0 && <button type="button" className="button button-ghost" onClick={() => go(step - 1)} aria-label="Étape précédente"><ArrowLeft size={16} aria-hidden="true" /> Retour</button>}
            <button type="submit" className="button button-primary" disabled={busy || (step === 2 && isWallet && (!wallet || !enough))}>
              {step === 2 ? (busy ? 'Paiement…' : isWallet ? `Payer ${price}` : 'Valider') : 'Continuer'} {!busy && <ArrowRight size={18} aria-hidden="true" />}
            </button>
          </div>}
          {step === 2 && needsAccount && <button type="button" className="button button-ghost" onClick={() => go(1)}><ArrowLeft size={16} aria-hidden="true" /> Retour</button>}
        </form>
      </GlassCard>

      <aside className="checkout-summary glass">
        <p className="eyebrow">RÉCAPITULATIF</p>
        <div className="pay-box-row"><span>Formation</span><strong>{formation.title}</strong></div>
        {methodId && <div className="pay-box-row"><span>Paiement</span><strong>{isWallet ? 'Mon solde' : method?.name}</strong></div>}
        <PriceBreakdown formation={formation} />
        {isPromoActive(formation) && <p className="field-hint">Prix spécial appliqué automatiquement.</p>}
        <p className="secure-note"><ShieldCheck size={15} aria-hidden="true" /> {isWallet ? 'Accès immédiat après paiement.' : 'Accès activé après vérification du paiement.'}</p>
      </aside>
    </div>
  </section>
}
