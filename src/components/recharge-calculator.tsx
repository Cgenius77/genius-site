import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { ArrowRight, Calculator as CalculatorIcon, CheckCircle2, LogIn, PlusCircle, X } from 'lucide-react'
import { rememberReturn } from '../lib/auth'
import { formatHtg } from '../lib/meru'
import { formatUnit } from '../lib/recharges'
import { planLink, savePlan, toDeposit } from '../lib/recharge-plan'
import { href, navigate } from '../router'
import type { OkQuote } from '../../functions/pricing.js'

// « Calculateur » of every recharge page (Meru, Wise, USDT… and the future ones): one component, opened as a
// bottom sheet on a phone and a centred window on a computer. Simulation only: it reads the page's live
// tariffs and the balance, and fills the form; it never pays, deposits or writes anything.
export type CalculatorService = {
  service: string; unit: string; rate: number; min: number; max: number; returnPath: string
  forNet: (net: number) => OkQuote | null; forBudget: (budget: number) => OkQuote | null
}
type Tab = 'receive' | 'budget'
const TABS: { id: Tab; label: string }[] = [{ id: 'receive', label: 'Je souhaite recevoir' }, { id: 'budget', label: 'Je dispose de' }]

// « 20,5 » or « 20.5 »: digits and one separator, two decimals.
const cleanDecimal = (v: string) => {
  const [int, ...rest] = v.replace(/\./g, ',').replace(/[^\d,]/g, '').split(',')
  return rest.length ? `${int.slice(0, 7)},${rest.join('').slice(0, 2)}` : int.slice(0, 7)
}

export function CalculatorButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="calc-open" aria-haspopup="dialog" onClick={onClick}><CalculatorIcon size={16} aria-hidden="true" /> Calculateur</button>
}

// balance: null = still loading. signedIn false = the balance part is replaced by a sign-in link.
export function RechargeCalculator({ cfg, signedIn, balance, onUse, onClose }: { cfg: CalculatorService; signedIn: boolean; balance: number | null; onUse: (htg: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const after = useRef<(() => void) | null>(null)
  const [tab, setTab] = useState<Tab>('receive')
  const [wish, setWish] = useState('')
  const [budget, setBudget] = useState('')
  const [closing, setClosing] = useState(false)
  const [view, setView] = useState<{ height: number; keyboard: number } | null>(null)

  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); return () => d?.close() }, [])
  // The sheet stays above the phone keyboard: its height and bottom follow the visible part of the screen.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const follow = () => setView({ height: Math.round(vv.height), keyboard: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) })
    follow()
    vv.addEventListener('resize', follow); vv.addEventListener('scroll', follow)
    return () => { vv.removeEventListener('resize', follow); vv.removeEventListener('scroll', follow) }
  }, [])
  // Closing animation first, then the action asked (fill the form, open the deposit…).
  const close = (then?: () => void) => { if (!closing) { after.current = then ?? null; setClosing(true) } }
  useEffect(() => {
    if (!closing) return
    const t = window.setTimeout(() => { const then = after.current; onClose(); then?.() }, window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 180)
    return () => window.clearTimeout(t)
  }, [closing]) // eslint-disable-line react-hooks/exhaustive-deps

  const fmt = (v: number) => formatUnit(v, cfg.unit)
  const net = Number(wish.replace(',', '.')) || 0
  const htgBudget = Number(budget) || 0
  // Same engine and same live tariffs as the form: a change in the admin updates these figures at once.
  const q = useMemo(() => tab === 'receive' ? (net > 0 ? cfg.forNet(net) : null) : (htgBudget > 0 ? cfg.forBudget(htgBudget) : null), [tab, net, htgBudget, cfg])
  const largest = useMemo(() => cfg.forBudget(cfg.max), [cfg])
  const missing = q && balance !== null ? toDeposit(q.debitHtg, balance) : null
  // Rounded so that the lines add up to the total.
  const feeHtg = q ? Math.round(q.feeHtg) : 0
  const rateText = `1 ${cfg.unit} = ${cfg.rate.toLocaleString('fr-FR')} HTG`
  const feeText = q ? `${fmt(q.feeUsd)} (${formatHtg(feeHtg)})` : ''

  const error = tab === 'receive'
    ? (net > 0 && !q && largest ? `Maximum ${fmt(largest.netUsd)} par recharge (${formatHtg(cfg.max)}).` : '')
    : (htgBudget > 0 && !q ? `Budget insuffisant : le minimum pour cette recharge est ${formatHtg(cfg.min)}, frais compris.` : '')

  const deposit = () => {
    if (!missing) return
    savePlan({ service: cfg.service, path: cfg.returnPath, net })
    close(() => navigate(`${href('depot')}?montant=${missing}`))
  }
  const signIn = () => { rememberReturn(planLink({ service: cfg.service, path: cfg.returnPath, net })); close(() => navigate(href('connexion'))) }
  const use = () => { if (q) { const htg = q.debitHtg; close(() => onUse(htg)) } }
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const other: Tab = tab === 'receive' ? 'budget' : 'receive'
    setTab(other); document.getElementById(`calc-tab-${other}`)?.focus()
  }

  return <dialog ref={box} className={`calc-sheet${closing ? ' is-closing' : ''}`} aria-labelledby="calc-titre"
    style={view ? { '--calc-h': `${view.height}px`, '--calc-kb': `${view.keyboard}px` } as CSSProperties : undefined}
    onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="calc-body">
      <div className="calc-head">
        <span className="calc-head-icon"><CalculatorIcon size={18} aria-hidden="true" /></span>
        <div><h2 id="calc-titre">Calculateur</h2><p>Recharge {cfg.service} · {rateText}</p></div>
        <button type="button" className="calc-close" aria-label="Fermer le calculateur" onClick={() => close()}><X size={18} aria-hidden="true" /></button>
      </div>

      <div className="calc-tabs" role="tablist" aria-label="Type de calcul">
        {TABS.map(t => <button key={t.id} id={`calc-tab-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} aria-controls="calc-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} onKeyDown={onTabKey}>{t.label}</button>)}
      </div>

      <div id="calc-panel" role="tabpanel" aria-labelledby={`calc-tab-${tab}`} className="calc-panel">
        <div className="calc-field">
          <label htmlFor="calc-montant">{tab === 'receive' ? `Montant net à recevoir (${cfg.unit})` : 'Budget total, frais compris (HTG)'}</label>
          <div className={`calc-control${error ? ' has-error' : ''}`}>
            {tab === 'receive'
              ? <input key="receive" id="calc-montant" inputMode="decimal" autoComplete="off" placeholder="0" value={wish} aria-describedby="calc-message" onChange={e => setWish(cleanDecimal(e.currentTarget.value))} />
              : <input key="budget" id="calc-montant" inputMode="numeric" autoComplete="off" placeholder="0" value={htgBudget ? htgBudget.toLocaleString('fr-FR') : ''} aria-describedby="calc-message" onChange={e => setBudget(e.currentTarget.value.replace(/\D/g, '').slice(0, 9))} />}
            <span>{tab === 'receive' ? cfg.unit : 'HTG'}</span>
          </div>
          <p id="calc-message" className={error ? 'field-error' : 'field-hint'} aria-live="polite">{error || `Recharge de ${formatHtg(cfg.min)} à ${formatHtg(cfg.max)}`}</p>
        </div>

        {q && tab === 'receive' && <>
          <dl className="calc-lines">
            <div><dt>Montant souhaité</dt><dd>{fmt(net)}</dd></div>
            {q.netUsd !== net && <div><dt>Vous recevrez</dt><dd>{fmt(q.netUsd)}</dd></div>}
            <div><dt>Taux de change</dt><dd>{rateText}</dd></div>
            <div><dt>Équivalent en HTG</dt><dd>{formatHtg(q.debitHtg - feeHtg)}</dd></div>
            <div><dt>Frais de service</dt><dd>{feeText}</dd></div>
            <div className="calc-total"><dt>Total nécessaire</dt><dd>{formatHtg(q.debitHtg)}</dd></div>
            {signedIn && <div><dt>Solde disponible</dt><dd>{balance === null ? '…' : formatHtg(Math.floor(balance))}</dd></div>}
          </dl>
          {q.netUsd !== net && q.debitHtg === cfg.min && <p className="calc-note">Le minimum pour cette recharge est {formatHtg(cfg.min)} : vous recevrez un peu plus que le montant souhaité.</p>}
          {!signedIn ? <>
              <div className="calc-result"><span>Total nécessaire</span><strong>{formatHtg(q.debitHtg)}</strong><small>Connectez-vous pour tenir compte de votre solde.</small></div>
              <button type="button" className="button button-primary button-block" onClick={signIn}><LogIn size={18} aria-hidden="true" /> Se connecter</button>
              <button type="button" className="button button-ghost button-block" onClick={use}>Continuer la recharge</button>
            </>
            : missing === null ? <p className="calc-note" role="status">Lecture de votre solde…</p>
            : missing > 0 ? <>
              <div className="calc-result" aria-live="polite"><span>Reste à déposer</span><strong>{formatHtg(missing)}</strong></div>
              <button type="button" className="button button-primary button-block" onClick={deposit}><PlusCircle size={18} aria-hidden="true" /> Effectuer un dépôt</button>
            </> : <>
              <p className="calc-enough" role="status"><CheckCircle2 size={18} aria-hidden="true" /> Votre solde est suffisant</p>
              <button type="button" className="button button-primary button-block" onClick={use}>Continuer la recharge <ArrowRight size={18} aria-hidden="true" /></button>
            </>}
        </>}

        {q && tab === 'budget' && <>
          <div className="calc-result" aria-live="polite"><span>Montant net à recevoir</span><strong>{fmt(q.netUsd)}</strong></div>
          <dl className="calc-lines">
            <div><dt>Budget disponible</dt><dd>{formatHtg(htgBudget)}</dd></div>
            <div><dt>Taux de change</dt><dd>{rateText}</dd></div>
            <div><dt>Frais de service</dt><dd>{feeText}</dd></div>
            <div className="calc-total"><dt>Montant total utilisé</dt><dd>{formatHtg(q.debitHtg)}</dd></div>
            {htgBudget > q.debitHtg && <div><dt>Montant non utilisé</dt><dd>{formatHtg(htgBudget - q.debitHtg)}</dd></div>}
          </dl>
          {htgBudget > q.debitHtg && <p className="calc-note">{q.debitHtg >= cfg.max ? `Le maximum est ${formatHtg(cfg.max)} par recharge.` : 'Envoyer plus ferait passer à la tranche de frais suivante : vous recevriez moins.'}</p>}
          <button type="button" className="button button-primary button-block" onClick={use}>Continuer la recharge <ArrowRight size={18} aria-hidden="true" /></button>
        </>}
        <p className="calc-foot">Simulation : aucun montant n’est débité. Le taux et les frais sont vérifiés à nouveau au paiement.</p>
      </div>
    </div>
  </dialog>
}
