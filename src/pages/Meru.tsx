import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, AtSign, CheckCircle2, Clock3, LogIn, MessageCircle, ShieldCheck, UserRound, Wallet, Zap } from 'lucide-react'
import { Field } from '../components/forms'
import { whatsapp } from '../components/ui'
import { rememberReturn, useAuth } from '../lib/auth'
import { useWallet } from '../lib/account'
import { formatHtg, formatUsd, meruQuote, payMeruWithWallet, useMeruSettings } from '../lib/meru'
import type { MeruSettings } from '../lib/meru'
import { href } from '../router'

const quick = [1000, 2500, 5000, 10000]

const payError = (e: unknown) => {
  const m = (e as Error)?.message
  if (m === 'insufficient-funds') return 'Solde insuffisant. Déposez de l’argent sur votre compte ou commandez sur WhatsApp.'
  if (m === 'amount') return 'Montant hors limites.'
  return 'Le paiement n’a pas pu être effectué. Le taux a peut-être changé : vérifiez le récapitulatif et réessayez.'
}

export function MeruPage() {
  const settings = useMeruSettings()
  return <section className="shell section page-head meru-page" aria-labelledby="meru-titre">
    <div className="meru-grid">
      <div className="meru-intro">
        <span className="eyebrow">RECHARGE MERU</span>
        <h1 id="meru-titre">Rechargez votre compte Meru en gourdes</h1>
        <p>Indiquez le montant en gourdes : vous voyez tout de suite combien de dollars vous recevrez sur votre compte Meru, frais compris.</p>
      </div>
      <div className="meru-more">
        <ol className="meru-steps">
          <li><span>1</span><div><strong>Saisissez le montant</strong><small>En gourdes, le calcul est automatique.</small></div></li>
          <li><span>2</span><div><strong>Indiquez votre compte Meru</strong><small>$MeruTag ou e-mail, et le nom du compte.</small></div></li>
          <li><span>3</span><div><strong>Payez</strong><small>Avec votre solde Genius Agency ou sur WhatsApp.</small></div></li>
        </ol>
        <ul className="meru-trust">
          <li><ShieldCheck size={18} aria-hidden="true" />Taux et frais affichés avant de payer</li>
          <li><Zap size={18} aria-hidden="true" />Traitement rapide par notre équipe</li>
          <li><MessageCircle size={18} aria-hidden="true" />Suivi sur WhatsApp et dans votre compte</li>
        </ul>
      </div>
      {settings === undefined ? <div className="meru-card on-light meru-skeleton" aria-busy="true" aria-label="Chargement du calculateur" />
        : settings === null || !settings.enabled ? <div className="meru-card on-light">
            <h2 className="meru-card-title">Service momentanément indisponible</h2>
            <p className="optional">La recharge Meru en ligne est en pause. Contactez-nous sur WhatsApp pour connaître le taux du jour.</p>
            <a className="button button-primary button-block" href={whatsapp('Bonjour Genius Agency, je souhaite recharger mon compte Meru. Quel est le taux du jour ?')}><MessageCircle size={18} aria-hidden="true" /> Demander sur WhatsApp</a>
          </div>
        : <Calculator settings={settings} />}
    </div>
  </section>
}

function Calculator({ settings }: { settings: MeruSettings }) {
  const { user, profile } = useAuth()
  const wallet = useWallet(user?.uid)
  const [raw, setRaw] = useState('')
  const [tag, setTag] = useState('')
  const [name, setName] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [payErr, setPayErr] = useState('')
  const [done, setDone] = useState<{ id: string; usd: number; htg: number } | null>(null)

  const htg = Number(raw.replace(/\D/g, '')) || 0
  const inRange = htg >= settings.min && htg <= settings.max
  const quote = useMemo(() => htg > 0 ? meruQuote(htg, settings) : null, [htg, settings])
  const balance = wallet?.htg ?? 0
  const enough = balance >= htg

  const validate = () => {
    const found: Record<string, string> = {}
    if (!htg) found.amount = 'Saisissez le montant en gourdes.'
    else if (!inRange) found.amount = `Le montant doit être entre ${formatHtg(settings.min)} et ${formatHtg(settings.max)}.`
    if (tag.trim().length < 3) found.tag = 'Indiquez votre $MeruTag ou l’e-mail de votre compte Meru.'
    if (name.trim().length < 2) found.name = 'Indiquez le nom inscrit sur le compte Meru.'
    setErrors(found)
    return Object.keys(found).length === 0
  }

  const message = () => `Bonjour Genius Agency, je souhaite recharger mon compte Meru.\n• Je paie : ${formatHtg(htg)}\n• Taux : $1 = ${settings.rate} HTG\n• Frais (${settings.feePercent} %) : ${quote ? formatUsd(quote.fee) : ''}\n• Je reçois : ${quote ? formatUsd(quote.received) : ''}\n• $MeruTag / e-mail : ${tag.trim()}\n• Nom du compte Meru : ${name.trim()}`

  const onWhatsApp = () => { if (validate()) window.location.assign(whatsapp(message())) }
  const onWallet = (event: FormEvent) => { event.preventDefault(); setPayErr(''); if (validate()) setConfirming(true) }
  const pay = async () => {
    if (!user) return
    setBusy(true); setPayErr('')
    try {
      const id = await payMeruWithWallet({ uid: user.uid, email: user.email ?? '', name: (profile?.fullName || name).trim().slice(0, 100), phone: profile?.phone ?? '', referredBy: profile?.referredBy ?? null, htg, meruTag: tag.trim().slice(0, 100), meruName: name.trim().slice(0, 100), settings })
      setDone({ id, usd: quote?.received ?? 0, htg }); setConfirming(false)
    } catch (e) { setPayErr(payError(e)) }
    finally { setBusy(false) }
  }

  if (done) return <div className="meru-card on-light meru-done" role="status">
    <CheckCircle2 size={44} aria-hidden="true" className="meru-done-icon" />
    <h2 className="meru-card-title">Demande envoyée</h2>
    <p>Nous avons reçu votre paiement de <strong>{formatHtg(done.htg)}</strong>. Vous recevrez <strong>{formatUsd(done.usd)}</strong> sur le compte Meru <strong>{tag.trim()}</strong>.</p>
    <p className="optional">N° {done.id.slice(0, 8).toUpperCase()} · suivez l’avancement dans votre compte.</p>
    <a className="button button-primary button-block" href={href('compte', 'demandes')}>Voir mes demandes <ArrowRight size={18} aria-hidden="true" /></a>
    <button type="button" className="button button-ghost button-block" onClick={() => { setDone(null); setRaw(''); setTag(''); setName('') }}>Nouvelle recharge</button>
  </div>

  return <form className="meru-card on-light" onSubmit={onWallet} noValidate aria-labelledby="meru-calc-titre">
    <h2 id="meru-calc-titre" className="meru-card-title">Calculateur de recharge</h2>

    <div className={`field meru-amount ${errors.amount ? 'has-error' : ''}`}>
      <label htmlFor="meru-montant">Montant à payer</label>
      <div className="meru-amount-control">
        <input id="meru-montant" inputMode="numeric" autoComplete="off" placeholder="0" value={htg ? htg.toLocaleString('fr-FR') : ''}
          aria-invalid={errors.amount ? true : undefined} aria-describedby="meru-montant-msg"
          onChange={e => { const v = e.currentTarget.value; setRaw(v.replace(/\D/g, '').slice(0, 9)); setConfirming(false) }} />
        <span className="meru-currency">HTG</span>
      </div>
      <p id="meru-montant-msg" className={errors.amount ? 'field-error' : 'field-hint'}>{errors.amount || `Minimum ${formatHtg(settings.min)} · maximum ${formatHtg(settings.max)}`}</p>
      <div className="chip-row meru-quick" role="group" aria-label="Montants rapides">
        {quick.filter(v => v >= settings.min && v <= settings.max).map(v => <button key={v} type="button" className={`chip ${htg === v ? 'is-active' : ''}`} aria-pressed={htg === v} onClick={() => { setRaw(String(v)); setConfirming(false) }}>{v.toLocaleString('fr-FR')}</button>)}
      </div>
    </div>

    <div className="meru-summary" aria-live="polite">
      <div><span>Vous payez</span><strong>{formatHtg(htg)}</strong></div>
      <div><span>Taux</span><strong>$1 = {settings.rate.toLocaleString('fr-FR')} HTG</strong></div>
      <div><span>Conversion</span><strong>{formatUsd(quote?.conversion ?? 0)}</strong></div>
      <div><span>Frais de service ({settings.feePercent.toLocaleString('fr-FR')} %)</span><strong>− {formatUsd(quote?.fee ?? 0)}</strong></div>
      <div className="meru-receive"><span>Vous recevez</span><strong>{formatUsd(quote && inRange ? quote.received : 0)}</strong></div>
    </div>

    <Field label="$MeruTag ou e-mail Meru" name="meru-tag" icon={AtSign} autoComplete="off" placeholder="$votretag ou nom@exemple.com" value={tag} error={errors.tag}
      onChange={e => { const v = e.currentTarget.value; setTag(v); setConfirming(false) }} />
    <Field label="Nom sur le compte Meru" name="meru-nom" icon={UserRound} autoComplete="name" placeholder="Prénom et nom" value={name} error={errors.name}
      onChange={e => { const v = e.currentTarget.value; setName(v); setConfirming(false) }} />

    {confirming && quote ? <div className="meru-confirm" role="alertdialog" aria-labelledby="meru-confirm-titre">
        <p id="meru-confirm-titre"><strong>Confirmer le paiement</strong></p>
        <p>{formatHtg(htg)} seront retirés de votre solde. Vous recevrez <strong>{formatUsd(quote.received)}</strong> sur <strong>{tag.trim()}</strong> ({name.trim()}).</p>
        {payErr && <p className="form-error" role="alert">{payErr}</p>}
        <div className="form-actions">
          <button type="button" className="button button-ghost" disabled={busy} onClick={() => setConfirming(false)}>Modifier</button>
          <button type="button" className="button button-primary" disabled={busy} onClick={pay}>{busy ? 'Paiement…' : 'Confirmer et payer'}</button>
        </div>
      </div>
      : <div className="meru-actions">
        {!user ? <a className="button button-primary button-block" href={href('connexion')} onClick={() => rememberReturn('/recharge-meru')}><LogIn size={18} aria-hidden="true" /> Se connecter pour payer avec mon solde</a>
          : <button type="submit" className="button button-primary button-block" disabled={htg > 0 && !enough}>
              <Wallet size={18} aria-hidden="true" /> Payer avec mon solde <span className="meru-balance">({formatHtg(balance)})</span></button>}
        {user && htg > 0 && !enough && <p className="field-hint meru-low">Solde insuffisant. <a className="inline-link" href={href('depot')}>Déposer de l’argent</a> ou commandez sur WhatsApp.</p>}
        <button type="button" className="button button-glass button-block meru-wa" onClick={onWhatsApp}><MessageCircle size={18} aria-hidden="true" /> Commander sur WhatsApp</button>
        <p className="meru-note"><Clock3 size={14} aria-hidden="true" /> Le taux peut changer : celui affiché ici est appliqué au moment du paiement.</p>
      </div>}
  </form>
}
