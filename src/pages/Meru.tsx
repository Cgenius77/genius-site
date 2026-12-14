import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDownUp, ArrowRight, AtSign, CheckCircle2, Clock3, LogIn, MessageCircle, ShieldCheck, UserRound, Wallet, X, Zap } from 'lucide-react'
import { Field } from '../components/forms'
import { CalculatorButton, RechargeCalculator } from '../components/recharge-calculator'
import type { CalculatorService } from '../components/recharge-calculator'
import { whatsapp } from '../components/ui'
import { rememberReturn, useAuth } from '../lib/auth'
import { useWallet } from '../lib/account'
import { PricingChanged, formatHtg, payMeru, useMeruPricing, useMeruSettings } from '../lib/meru'
import type { MeruSettings } from '../lib/meru'
import { minHtgFor, quote as pricingQuote, quoteForBudget, quoteForNet, tariffLines } from '../../functions/pricing.js'
import type { ActivePricing } from '../../functions/pricing.js'
import { payRecharge, useServicePricing } from '../lib/pricing'
import { formatUnit, useRecharge, useRecharges } from '../lib/recharges'
import type { Recharge } from '../lib/recharges'
import { clearPlan, wishedNet } from '../lib/recharge-plan'
import { href, routeParam } from '../router'

const quick = [1000, 2500, 5000, 10000]

const payError = (e: unknown) => {
  const m = (e as Error)?.message
  if (m === 'insufficient-funds') return 'Solde insuffisant. Déposez de l’argent sur votre compte ou commandez sur WhatsApp.'
  if (m === 'amount') return 'Montant hors limites.'
  if (m === 'pricing-changed') return 'Les frais de service viennent d’être mis à jour. Vérifiez le nouveau récapitulatif, puis confirmez à nouveau.'
  if (m === 'disabled') return 'La recharge en ligne vient d’être mise en pause. Aucun montant n’a été débité.'
  if (m === 'email-not-verified') return 'Confirmez d’abord votre adresse e-mail (code reçu par e-mail) pour payer avec votre solde.'
  return 'Le paiement n’a pas pu être effectué. Le taux a peut-être changé : vérifiez le récapitulatif et réessayez.'
}

// Everything the calculator needs, for Meru (settings/meru) and for the other recharges (recharges/{id}).
// quote: null = no valid quote for this amount (the page shows 0 and refuses to pay).
type CalcQuote = { conversion: number; fee: number; feeHtg: number | null; received: number }
type PayInput = { uid: string; email: string; name: string; phone: string; referredBy: string | null; htg: number; account: string; accountName: string; requestId: string; quote: CalcQuote }
type CalcConfig = CalculatorService & {
  key: string
  feeLabel: string; waFeeLabel: string; quote: (htg: number) => CalcQuote | null; tariffs?: string[]; version?: number
  accountLabel: string; accountPlaceholder: string; nameLabel: string; accountError: string; nameError: string
  pay: (p: PayInput) => Promise<string>
}
// Every recharge (Meru, Wise, USDT…): the fees come from the service's own active tariffs (tranches,
// percentage or hybrid), recomputed by the server at payment. Same calculator for all.
const priced = (rate: number, minSet: number, max: number, unit: string, pricing: ActivePricing) => { const min = Math.max(minSet, minHtgFor(rate, pricing)); return {
  rate, unit, min, max,
  feeLabel: 'Frais de service', waFeeLabel: 'Frais de service', tariffs: tariffLines(pricing, unit), version: pricing.version,
  quote: (htg: number) => { const q = pricingQuote(htg, rate, pricing, unit); return q.ok ? { conversion: q.grossUsd, fee: q.feeUsd, feeHtg: q.feeHtg, received: q.netUsd } : null },
  forNet: (net: number) => quoteForNet(net, rate, pricing, unit, min, max),
  forBudget: (budget: number) => quoteForBudget(budget, rate, pricing, unit, min, max),
} }
const meruConfig = (s: MeruSettings, pricing: ActivePricing): CalcConfig => ({
  key: 'meru', service: 'Meru', ...priced(s.rate, s.min, s.max, 'USD', pricing),
  accountLabel: '$MeruTag ou adresse e-mail Meru', accountPlaceholder: '$votretag ou nom@exemple.com', nameLabel: 'Nom du bénéficiaire (compte Meru)',
  accountError: 'Indiquez votre $MeruTag ou l’e-mail de votre compte Meru.', nameError: 'Indiquez le nom inscrit sur le compte Meru.', returnPath: '/recharge-meru',
  pay: p => payMeru({ htg: p.htg, meruTag: p.account, meruName: p.accountName, requestId: p.requestId, version: pricing.version, rate: s.rate, netUsd: p.quote.received }),
})
const rechargeConfig = (r: Recharge, pricing: ActivePricing): CalcConfig => ({
  key: r.id, service: r.name, ...priced(r.rate, r.min, r.max, r.unit, pricing),
  accountLabel: r.accountLabel, accountPlaceholder: r.accountPlaceholder, nameLabel: r.nameLabel,
  accountError: `Indiquez : ${r.accountLabel}.`, nameError: `Indiquez : ${r.nameLabel}.`, returnPath: `/recharge/${r.id}`,
  pay: p => payRecharge({ serviceId: r.id, htg: p.htg, account: p.account, accountName: p.accountName, requestId: p.requestId, version: pricing.version, rate: r.rate, net: p.quote.received }),
})

// Tabs to switch between the recharge services that are open (Meru first).
function RechargeSwitch({ current }: { current: string }) {
  const meru = useMeruSettings()
  const others = useRecharges()
  const items = [...(meru?.enabled ? [{ key: 'meru', name: 'Meru', link: href('recharge-meru') }] : []), ...(others ?? []).map(r => ({ key: r.id, name: r.name, link: href('recharge', r.id) }))]
  if (items.length < 2) return null
  return <nav className="recharge-switch" aria-label="Choisir la recharge">{items.map(i => <a key={i.key} href={i.link} className="chip" aria-current={i.key === current ? 'page' : undefined}>{i.name}</a>)}</nav>
}

function Unavailable({ service }: { service: string }) {
  return <div className="meru-off">
    <h2>Service momentanément indisponible</h2>
    <p>La recharge {service} en ligne est en pause. Contactez-nous sur WhatsApp pour connaître le taux du jour.</p>
    <a className="button button-primary button-block meru-cta" href={whatsapp(`Bonjour Genius Agency, je souhaite recharger mon compte ${service}. Quel est le taux du jour ?`)}><MessageCircle size={18} aria-hidden="true" /> Demander sur WhatsApp</a>
  </div>
}

export function MeruPage() {
  const settings = useMeruSettings()
  const pricing = useMeruPricing(settings)
  const cfg = useMemo(() => settings && pricing ? meruConfig(settings, pricing) : null, [settings, pricing])
  return <RechargeLayout current="meru" title="Recharge Meru" service="Meru">
    {settings === undefined || (settings?.enabled && pricing === undefined) ? <div className="meru-skeleton" aria-busy="true" aria-label="Chargement du calculateur" />
      : settings === null || !settings.enabled || !cfg ? <Unavailable service="Meru" />
      : <Calculator cfg={cfg} />}
  </RechargeLayout>
}

// "Consulter les frais de service": the active tariffs only.
function FeesDialog({ lines, unit, onClose }: { lines: string[]; unit: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
  return <dialog ref={ref} className="meru-fees" aria-labelledby="meru-fees-titre" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) ref.current?.close() }}>
    <div className="meru-fees-head">
      <h2 id="meru-fees-titre">Frais de service</h2>
      <button type="button" className="meru-fees-close" aria-label="Fermer" onClick={() => ref.current?.close()}><X size={18} aria-hidden="true" /></button>
    </div>
    <ul>{lines.map(l => <li key={l}>{l}</li>)}</ul>
    <p>Les frais sont calculés sur le montant converti en {unit === 'USD' ? 'dollars' : unit} et déduits du montant reçu. Le montant débité de votre solde est celui que vous saisissez.</p>
  </dialog>
}

// /recharge/wise, /recharge/usdt… (services added in the admin)
export function RechargePage() {
  const id = routeParam()
  const r = useRecharge(id)
  const pricing = useServicePricing(id, r === undefined ? undefined : r?.feePercent ?? null)
  const cfg = useMemo(() => r && pricing ? rechargeConfig(r, pricing) : null, [r, pricing])
  const name = r?.name ?? 'en ligne'
  return <RechargeLayout current={id} title={`Recharge ${name}`} service={r?.name ?? ''} description={r?.description}>
    {r === undefined || (r?.enabled && pricing === undefined) ? <div className="meru-skeleton" aria-busy="true" aria-label="Chargement du calculateur" />
      : r === null ? <div className="meru-off"><h2>Recharge introuvable</h2><p>Ce service n’existe pas ou n’est plus proposé.</p><a className="button button-primary button-block meru-cta" href={href('services', 'paiements')}>Voir les recharges</a></div>
      : !r.enabled || !cfg ? <Unavailable service={r.name} />
      : <Calculator key={r.id} cfg={cfg} />}
  </RechargeLayout>
}

function RechargeLayout({ current, title, service, description, children }: { current: string; title: string; service: string; description?: string; children: React.ReactNode }) {
  return <section className="meru-page" aria-labelledby="meru-titre">
    <div className="shell meru-layout">
      <div className="meru-card">
        <header className="meru-head">
          <span className="meru-head-icon"><Wallet size={22} aria-hidden="true" /></span>
          <div><h1 id="meru-titre">{title}</h1><p>{description || 'Genius Agency — Services financiers'}</p></div>
        </header>
        <RechargeSwitch current={current} />
        {children}
      </div>
      <aside className="meru-aside" aria-label="Comment ça marche">
        <h2>Comment ça marche</h2>
        <ol className="meru-steps">
          <li><span>1</span><div><strong>Saisissez le montant</strong><small>En gourdes, le calcul est automatique.</small></div></li>
          <li><span>2</span><div><strong>Indiquez le bénéficiaire</strong><small>{service === 'Meru' ? '$MeruTag ou e-mail, et le nom du compte.' : 'Le compte qui reçoit, et le nom du titulaire.'}</small></div></li>
          <li><span>3</span><div><strong>Payez</strong><small>Avec votre solde Genius Agency ou sur WhatsApp.</small></div></li>
        </ol>
        <ul className="meru-trust">
          <li><ShieldCheck size={17} aria-hidden="true" />Taux et frais affichés avant de payer</li>
          <li><Zap size={17} aria-hidden="true" />Traitement rapide par notre équipe</li>
          <li><MessageCircle size={17} aria-hidden="true" />Suivi sur WhatsApp et dans votre compte</li>
        </ul>
      </aside>
    </div>
  </section>
}

function Calculator({ cfg }: { cfg: CalcConfig }) {
  const settings = cfg
  const { user, profile } = useAuth()
  const wallet = useWallet(user?.uid)
  // Back from the calculator's deposit (?recevoir=20): the amount is computed again with today's tariffs.
  const [raw, setRaw] = useState(() => { const net = wishedNet(); return String((net && cfg.forNet(net)?.debitHtg) || '') })
  const [tag, setTag] = useState('')
  const [name, setName] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [payErr, setPayErr] = useState('')
  const [done, setDone] = useState<{ id: string; usd: number; htg: number } | null>(null)
  const [showFees, setShowFees] = useState(false)
  const [showCalc, setShowCalc] = useState(false)
  // « Continuer la recharge »: fills the amount of this form, nothing else.
  const fillAmount = (v: number) => { setRaw(String(v)); setConfirming(false); setErrors({}); setPayErr(''); document.getElementById('meru-montant')?.scrollIntoView({ block: 'center' }) }
  // One id per confirmed summary: a double tap or a network retry never pays twice.
  const requestId = useRef('')
  const newRequest = () => { requestId.current = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '') }
  // Tariffs updated while the summary is open: the summary shows the new figures and asks to reconfirm.
  const seenVersion = useRef(cfg.version)
  const seenRate = useRef(cfg.rate)
  useEffect(() => {
    if (seenVersion.current === cfg.version && seenRate.current === cfg.rate) return
    seenVersion.current = cfg.version; seenRate.current = cfg.rate
    if (confirming) { setPayErr(payError(new PricingChanged())); newRequest() }
  }, [cfg.version, cfg.rate, confirming])

  const fmt = (v: number) => formatUnit(v, cfg.unit)
  const htg = Number(raw.replace(/\D/g, '')) || 0
  const inRange = htg >= settings.min && htg <= settings.max
  const quote = useMemo(() => htg > 0 && inRange ? cfg.quote(htg) : null, [htg, inRange, cfg])
  const balance = wallet?.htg ?? 0
  const enough = balance >= htg

  const validate = () => {
    const found: Record<string, string> = {}
    if (!htg) found.amount = 'Saisissez le montant en gourdes.'
    else if (!inRange || !quote) found.amount = `Le montant doit être entre ${formatHtg(settings.min)} et ${formatHtg(settings.max)}.`
    if (tag.trim().length < 3) found.tag = cfg.accountError
    if (name.trim().length < 2) found.name = cfg.nameError
    setErrors(found)
    return Object.keys(found).length === 0
  }

  const message = () => `Bonjour Genius Agency, je souhaite recharger mon compte ${cfg.service}.\n• Je paie : ${formatHtg(htg)}\n• Taux : 1 ${cfg.unit} = ${settings.rate} HTG\n• ${cfg.waFeeLabel} : ${quote ? fmt(quote.fee) : ''}\n• Je reçois : ${quote ? fmt(quote.received) : ''}\n• ${cfg.accountLabel} : ${tag.trim()}\n• ${cfg.nameLabel} : ${name.trim()}`

  const onWhatsApp = () => { if (validate()) window.location.assign(whatsapp(message())) }
  const onWallet = (event: FormEvent) => { event.preventDefault(); setPayErr(''); if (validate()) { newRequest(); setConfirming(true) } }
  const pay = async () => {
    if (!user || !quote) return
    setBusy(true); setPayErr('')
    try {
      const id = await cfg.pay({ uid: user.uid, email: user.email ?? '', name: (profile?.fullName || name).trim().slice(0, 100), phone: profile?.phone ?? '', referredBy: profile?.referredBy ?? null, htg, account: tag.trim().slice(0, 100), accountName: name.trim().slice(0, 100), requestId: requestId.current, quote })
      clearPlan(); setDone({ id, usd: quote.received, htg }); setConfirming(false)
    } catch (e) { if (e instanceof PricingChanged) newRequest(); setPayErr(payError(e)) }
    finally { setBusy(false) }
  }

  if (done) return <div className="meru-done" role="status">
    <CheckCircle2 size={44} aria-hidden="true" className="meru-done-icon" />
    <h2>Demande envoyée</h2>
    <p>Nous avons reçu votre paiement de <strong>{formatHtg(done.htg)}</strong>. Vous recevrez <strong>{fmt(done.usd)}</strong> sur le compte {cfg.service} <strong>{tag.trim()}</strong>.</p>
    <p className="optional">N° {done.id.slice(0, 8).toUpperCase()} · suivez l’avancement dans votre compte.</p>
    <a className="button button-primary button-block" href={href('compte', 'demandes')}>Voir mes demandes <ArrowRight size={18} aria-hidden="true" /></a>
    <button type="button" className="button button-ghost button-block" onClick={() => { setDone(null); setRaw(''); setTag(''); setName('') }}>Nouvelle recharge</button>
  </div>

  return <><form className="meru-form" onSubmit={onWallet} noValidate aria-label={`Calculateur de recharge ${cfg.service}`}>
    <div className="meru-block">
      <div className={`field meru-amount ${errors.amount ? 'has-error' : ''}`}>
        <div className="meru-amount-head"><label htmlFor="meru-montant" className="meru-label">Vous envoyez</label><CalculatorButton onClick={() => setShowCalc(true)} /></div>
        <div className="meru-amount-control">
          <input id="meru-montant" inputMode="numeric" autoComplete="off" placeholder="0" value={htg ? htg.toLocaleString('fr-FR') : ''}
            aria-invalid={errors.amount ? true : undefined} aria-describedby="meru-montant-msg"
            onChange={e => { const v = e.currentTarget.value; setRaw(v.replace(/\D/g, '').slice(0, 9)); setConfirming(false) }} />
          <span className="meru-currency"><span className="meru-flag" aria-hidden="true">HT</span>HTG</span>
        </div>
        <p id="meru-montant-msg" className={errors.amount ? 'field-error' : 'field-hint'}>{errors.amount || `Minimum ${formatHtg(settings.min)} · maximum ${formatHtg(settings.max)}`}</p>
        <div className="meru-quick" role="group" aria-label="Montants rapides">
          {quick.filter(v => v >= settings.min && v <= settings.max).map(v => <button key={v} type="button" className={htg === v ? 'is-active' : ''} aria-pressed={htg === v} onClick={() => { setRaw(String(v)); setConfirming(false) }}>{v.toLocaleString('fr-FR')}</button>)}
        </div>
      </div>
    </div>

    <div className="meru-divider" aria-hidden="true"><span><ArrowDownUp size={18} /></span></div>

    <div className="meru-receive" aria-live="polite">
      <p className="meru-label">Vous recevez sur {cfg.service}</p>
      <p className="meru-receive-amount">{fmt(quote ? quote.received : 0)}<span>{cfg.unit}</span></p>
      <dl className="meru-rates">
        <div><dt>Montant envoyé</dt><dd>{formatHtg(htg)}</dd></div>
        <div><dt>Taux de change</dt><dd>1 {cfg.unit} = {settings.rate.toLocaleString('fr-FR')} HTG</dd></div>
        <div><dt>Conversion</dt><dd>{fmt(quote?.conversion ?? 0)}</dd></div>
        <div><dt>{cfg.feeLabel}</dt><dd>− {fmt(quote?.fee ?? 0)}{quote?.feeHtg != null && <small className="meru-fee-htg"> ({formatHtg(quote.feeHtg)})</small>}</dd></div>
        {cfg.tariffs && <div className="meru-total"><dt>Total à payer</dt><dd>{formatHtg(quote ? htg : 0)}</dd></div>}
      </dl>
      {cfg.tariffs && <button type="button" className="meru-fees-link" onClick={() => setShowFees(true)}>Consulter les frais de service</button>}
      {showFees && cfg.tariffs && <FeesDialog lines={cfg.tariffs} unit={cfg.unit} onClose={() => setShowFees(false)} />}
    </div>

    <fieldset className="meru-block meru-beneficiary">
      <legend className="meru-label">Informations du bénéficiaire</legend>
      <Field label={cfg.accountLabel} name="meru-tag" icon={AtSign} autoComplete="off" placeholder={cfg.accountPlaceholder} value={tag} error={errors.tag}
        onChange={e => { const v = e.currentTarget.value; setTag(v); setConfirming(false) }} />
      <Field label={cfg.nameLabel} name="meru-nom" icon={UserRound} autoComplete="name" placeholder="Prénom et nom" value={name} error={errors.name}
        onChange={e => { const v = e.currentTarget.value; setName(v); setConfirming(false) }} />
    </fieldset>

    {confirming && quote ? <div className="meru-confirm" role="alertdialog" aria-labelledby="meru-confirm-titre">
        <p id="meru-confirm-titre"><strong>Confirmer le paiement</strong></p>
        <p>{formatHtg(htg)} seront retirés de votre solde.{cfg.tariffs && <> Frais de service : {fmt(quote.fee)}.</>} Vous recevrez <strong>{fmt(quote.received)}</strong> sur <strong>{tag.trim()}</strong> ({name.trim()}).</p>
        {payErr && <p className="form-error" role="alert">{payErr}</p>}
        <div className="form-actions">
          <button type="button" className="button button-ghost" disabled={busy} onClick={() => setConfirming(false)}>Modifier</button>
          <button type="button" className="button button-primary" disabled={busy} onClick={pay}>{busy ? 'Paiement…' : 'Confirmer et payer'}</button>
        </div>
      </div>
      : <div className="meru-actions">
        {!user ? <a className="button button-primary button-block meru-cta" href={href('connexion')} onClick={() => rememberReturn(cfg.returnPath)}><LogIn size={18} aria-hidden="true" /> Se connecter pour payer avec mon solde</a>
          : <button type="submit" className="button button-primary button-block meru-cta" disabled={htg > 0 && !enough}>
              <Wallet size={18} aria-hidden="true" /> Payer avec mon solde <span className="meru-balance">({formatHtg(balance)})</span></button>}
        {user && htg > 0 && !enough && <p className="field-hint meru-low">Solde insuffisant. <a className="inline-link" href={href('depot')}>Déposer de l’argent</a> ou commandez sur WhatsApp.</p>}
        <button type="button" className="button button-block meru-wa" onClick={onWhatsApp}><MessageCircle size={18} aria-hidden="true" /> Commander sur WhatsApp</button>
        <p className="meru-note"><Clock3 size={14} aria-hidden="true" /> Le taux peut changer : celui affiché ici est appliqué au moment du paiement.</p>
      </div>}
  </form>
  {showCalc && <RechargeCalculator cfg={cfg} signedIn={Boolean(user)} balance={wallet ? wallet.htg : null} onUse={fillAmount} onClose={() => setShowCalc(false)} />}</>
}
