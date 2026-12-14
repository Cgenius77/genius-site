import { useEffect, useState } from 'react'
import { CheckCircle2, Clock, LoaderCircle, XCircle } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { rememberReturn, useAuth } from '../lib/auth'
import { formatMoney } from '../lib/account'
import { forgetMoncashOrder, verifyMoncash } from '../lib/moncash'
import { planLink, readPlan } from '../lib/recharge-plan'
import { href, navigate } from '../router'

type View = { state: 'checking' } | { state: 'paid'; amount?: number } | { state: 'pending' } | { state: 'failed'; message: string }

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

// Return URL of MonCash (/moncash/retour?transactionId=…). The server checks the payment with
// MonCash and credits the balance; this page only shows the result.
export function MoncashReturn() {
  const { user, loading } = useAuth()
  const [view, setView] = useState<View>({ state: 'checking' })
  const [attempt, setAttempt] = useState(0)
  // A top-up prepared in the calculator before this deposit.
  const [plan] = useState(readPlan)
  const params = new URLSearchParams(window.location.search)
  const transactionId = (params.get('transactionId') ?? params.get('transaction_id') ?? '').trim()

  useEffect(() => {
    if (loading || !user) return
    let stop = false
    ;(async () => {
      setView({ state: 'checking' })
      // MonCash can take a few seconds to confirm: check up to 5 times.
      for (let i = 0; i < 5 && !stop; i++) {
        try {
          const r = await verifyMoncash(transactionId)
          if (stop) return
          if (r.status === 'paid') { forgetMoncashOrder(); setView({ state: 'paid', amount: r.amount }); return }
          if (r.status === 'mismatch') { setView({ state: 'failed', message: 'Le montant payé ne correspond pas à la demande. Notre équipe va vérifier votre paiement : contactez-nous sur WhatsApp avec votre numéro de transaction.' }); return }
        } catch (e) {
          if (stop) return
          if ((e as Error).message === 'not-found' || (e as Error).message === 'bad-id') {
            setView({ state: 'failed', message: 'Paiement introuvable. Si vous avez été débité, contactez-nous sur WhatsApp avec votre numéro de transaction.' }); return
          }
        }
        await wait(3000)
      }
      if (!stop) setView({ state: 'pending' })
    })()
    return () => { stop = true }
  }, [loading, user, transactionId, attempt])

  if (!loading && !user) return <section className="shell section checkout"><GlassCard className="checkout-card done-box">
    <h1 className="checkout-title">Connectez-vous pour voir votre paiement</h1>
    <button type="button" className="button button-primary" onClick={() => { rememberReturn(window.location.pathname + window.location.search); navigate(href('connexion')) }}>Se connecter</button>
  </GlassCard></section>

  return <section className="shell section checkout" aria-labelledby="mc-title">
    <h1 id="mc-title" className="checkout-title">Paiement MonCash</h1>
    <GlassCard className="checkout-card done-box"><div className="done-box" aria-live="polite">
      {view.state === 'checking' && <>
        <LoaderCircle size={44} className="done-icon spin" aria-hidden="true" />
        <h2 className="checkout-step-title">Vérification du paiement…</h2>
        <p className="auth-subtitle">Ne fermez pas cette page, cela prend quelques secondes.</p>
      </>}
      {view.state === 'paid' && <>
        <CheckCircle2 size={44} className="done-icon" aria-hidden="true" />
        <h2 className="checkout-step-title">Dépôt réussi</h2>
        <p className="auth-subtitle">{view.amount ? `${formatMoney(view.amount, 'HTG')} ont été ajoutés à votre solde.` : 'Votre solde a été crédité.'}</p>
        {transactionId && <p className="order-number">Transaction MonCash {transactionId}</p>}
        {plan && <a className="button button-primary button-block" href={planLink(plan)}>Continuer la recharge {plan.service}</a>}
        <a className={`button ${plan ? 'button-ghost' : 'button-primary'} button-block`} href={href('compte')}>Voir mon solde</a>
      </>}
      {view.state === 'pending' && <>
        <Clock size={44} className="done-icon is-wait" aria-hidden="true" />
        <h2 className="checkout-step-title">Paiement pas encore confirmé</h2>
        <p className="auth-subtitle">Si vous avez validé le paiement sur MonCash, votre solde sera crédité automatiquement dès la confirmation. Sinon, vous pouvez recommencer le dépôt.</p>
        <button type="button" className="button button-primary button-block" onClick={() => setAttempt(a => a + 1)}>Vérifier à nouveau</button>
        <a className="button button-ghost button-block" href={href('compte')}>Retour à mon compte</a>
      </>}
      {view.state === 'failed' && <>
        <XCircle size={44} className="done-icon is-error" aria-hidden="true" />
        <h2 className="checkout-step-title">Paiement non confirmé</h2>
        <p className="auth-subtitle">{view.message}</p>
        <a className="button button-primary button-block" href={href('depot')}>Refaire un dépôt</a>
      </>}
    </div></GlassCard>
  </section>
}
