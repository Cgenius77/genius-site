import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Eye, EyeOff, Hash, ImagePlus, QrCode, RefreshCw, Trash2, UserRound, Wallet as WalletIcon, X } from 'lucide-react'
import { Field } from './forms'
import { MethodLogo } from './method-logo'
import { formatMoney, refreshWallet } from '../lib/account'
import type { Wallet } from '../lib/account'
import { encodeImage } from '../lib/image'
import { newWithdrawalId, requestWithdrawal, useWithdrawalMethods, useWithdrawalsEnabled, withdrawalFee, withdrawalReceived } from '../lib/withdrawals'
import type { WithdrawalMethod } from '../lib/withdrawals'

const HIDE_KEY = 'genius-hide-balance'
const readHidden = () => { try { return localStorage.getItem(HIDE_KEY) === '1' } catch { return false } }

type Customer = { uid: string; firstName: string; name: string; email: string; phone: string }

// Balance card of the client space: solid blue, HTG and USD balances, Déposer / Retirer.
export function WalletCard({ wallet, customer }: { wallet: Wallet | null; customer: Customer }) {
  const enabled = useWithdrawalsEnabled()
  const methods = useWithdrawalMethods()
  const [hidden, setHidden] = useState(readHidden)
  const [refreshing, setRefreshing] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const loading = enabled === undefined || methods === null
  const available = !!enabled && (methods?.length ?? 0) > 0

  const toggle = () => setHidden(h => { try { localStorage.setItem(HIDE_KEY, h ? '0' : '1') } catch { /* private mode */ } return !h })
  const refresh = async () => {
    setRefreshing(true)
    try { await refreshWallet(customer.uid) } catch { /* the live listener keeps the last value */ }
    finally { setRefreshing(false) }
  }
  const show = (amount: number | undefined, currency: 'HTG' | 'USD') => wallet === null || amount === undefined ? '—' : hidden ? '••••••' : formatMoney(amount, currency)

  return <section className="wallet-card" aria-labelledby="wallet-titre">
    <div className="wallet-circles" aria-hidden="true"><i /><i /><i /><i /></div>
    <div className="wallet-top">
      <div>
        <h2 id="wallet-titre" className="wallet-hello">{customer.firstName ? <>Bonjour <strong>{customer.firstName}</strong></> : 'Bonjour'}</h2>
        <p className="wallet-sub">Bienvenue sur votre espace Genius Agency</p>
      </div>
      <div className="wallet-tools">
        <button type="button" onClick={toggle} aria-pressed={hidden} aria-label={hidden ? 'Afficher les soldes' : 'Masquer les soldes'}>
          {hidden ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button>
        <button type="button" onClick={refresh} disabled={refreshing} className={refreshing ? 'is-spinning' : ''} aria-label="Actualiser les soldes">
          <RefreshCw size={18} aria-hidden="true" /></button>
      </div>
    </div>

    <div className="wallet-balances" aria-live="polite">
      <div className="wallet-balance"><p className="wallet-label">Solde en gourdes</p><p className="wallet-amount">{show(wallet?.htg, 'HTG')}</p></div>
      <div className="wallet-balance"><p className="wallet-label">Solde en dollars</p><p className="wallet-amount">{show(wallet?.usd, 'USD')}</p></div>
    </div>

    <div className="wallet-actions">
      <a className="wallet-btn is-deposit" href="/depot"><ArrowDownToLine size={18} aria-hidden="true" /> Déposer</a>
      <button type="button" className="wallet-btn is-withdraw" disabled={!available} aria-describedby={!available && !loading ? 'wallet-off' : undefined}
        onClick={() => setWithdrawing(true)}><ArrowUpFromLine size={18} aria-hidden="true" /> Retirer</button>
    </div>
    {!available && !loading && <p id="wallet-off" className="wallet-off"><AlertCircle size={15} aria-hidden="true" /> Les retraits sont temporairement indisponibles.</p>}

    {withdrawing && available && methods && <WithdrawDialog methods={methods} wallet={wallet ?? { htg: 0, usd: 0 }} customer={customer} onClose={() => setWithdrawing(false)} />}
  </section>
}

const withdrawError = (e: unknown) => {
  const m = (e as { message?: string; code?: string })
  if (m.message === 'insufficient-funds') return 'Solde insuffisant pour ce retrait.'
  if (m.code === 'permission-denied') return 'La demande a été refusée : les retraits, les frais ou les limites ont peut-être changé. Fermez la fenêtre et réessayez.'
  return 'La demande n’a pas pu être envoyée. Vérifiez votre connexion et réessayez.'
}

const TRC20 = /^T[1-9A-HJ-NP-Za-km-z]{33}$/
const parseAmount = (raw: string, currency: 'HTG' | 'USD') => {
  if (currency === 'HTG') return Number(raw.replace(/\D/g, '')) || 0
  const n = Number(raw.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}

function WithdrawDialog({ methods, wallet, customer, onClose }: { methods: WithdrawalMethod[]; wallet: Wallet; customer: Customer; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const qrInput = useRef<HTMLInputElement>(null)
  // One id per form: sending twice (double click, network retry) cannot create two debits.
  const [requestId] = useState(newWithdrawalId)
  const [methodId, setMethodId] = useState(methods[0]?.id ?? '')
  const [raw, setRaw] = useState('')
  const [account, setAccount] = useState('')
  const [accountName, setAccountName] = useState(customer.name)
  const [qr, setQr] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [sendError, setSendError] = useState('')
  const [done, setDone] = useState<{ amount: number; received: number; method: WithdrawalMethod } | null>(null)

  useEffect(() => {
    const dialog = box.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])

  const method = methods.find(m => m.id === methodId) ?? methods[0]
  const currency = method.currency
  const crypto = method.kind === 'crypto'
  const balance = currency === 'USD' ? wallet.usd : wallet.htg
  const amount = parseAmount(raw, currency)
  const money = (n: number) => formatMoney(n, currency)
  const fee = withdrawalFee(amount, method.feePercent)
  const received = withdrawalReceived(amount, method.feePercent)

  const pickMethod = (m: WithdrawalMethod) => { setMethodId(m.id); setErrors({}); setSendError(''); if (m.currency !== currency) setRaw('') }
  const pickQr = async (file: File | undefined) => {
    if (!file) return
    try {
      if (!file.type.startsWith('image/')) throw new Error('type')
      const image = await encodeImage(file, 800, 0.85)
      if (image.length > 690000) throw new Error('size')
      setQr(image); setErrors(e => ({ ...e, qr: '' }))
    } catch { setErrors(e => ({ ...e, qr: 'Image invalide ou trop lourde. Essayez une capture d’écran du QR code.' })) }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const found: Record<string, string> = {}
    if (!amount) found.amount = 'Saisissez le montant à retirer.'
    else if (amount < method.min || amount > method.max) found.amount = `Le montant doit être entre ${money(method.min)} et ${money(method.max)}.`
    else if (amount > balance) found.amount = `Montant supérieur à votre solde en ${currency === 'USD' ? 'dollars' : 'gourdes'}.`
    const acc = account.trim()
    if (crypto) { if (method.network === 'TRC20' ? !TRC20.test(acc) : acc.length < 10) found.account = `Adresse ${method.network || ''} invalide. Copiez-la depuis votre application Binance.` }
    else if (acc.replace(/\s/g, '').length < 8) found.account = 'Indiquez le numéro du compte qui reçoit l’argent.'
    if (!crypto && accountName.trim().length < 2) found.accountName = 'Indiquez le nom inscrit sur ce compte.'
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    setBusy(true); setSendError('')
    try {
      await requestWithdrawal({ id: requestId, uid: customer.uid, name: customer.name, email: customer.email, phone: customer.phone, amount, method,
        account: acc, accountName: crypto ? '' : accountName.trim(), qr })
      setDone({ amount, received, method })
    } catch (e) { setSendError(withdrawError(e)) }
    finally { setBusy(false) }
  }

  return <dialog ref={box} className="quote-dialog withdraw-dialog" aria-labelledby="retrait-titre"
    onCancel={e => { e.preventDefault(); if (!busy) onClose() }} onClick={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
    <div className="withdraw-body">
      <h2 id="retrait-titre">Retirer de l’argent</h2>
      {done ? <div className="withdraw-done" role="status">
          <CheckCircle2 size={40} aria-hidden="true" />
          <p><strong>Demande envoyée.</strong> {formatMoney(done.amount, done.method.currency)} sont réservés sur votre solde. Vous recevrez <strong>{formatMoney(done.received, done.method.currency)}</strong> sur {done.method.name}{done.method.network ? ` (${done.method.network})` : ''} après vérification par notre équipe.</p>
          <p className="field-hint">Suivez l’avancement dans « Historique des transactions ». Si la demande est refusée, le montant revient sur votre solde.</p>
          <button type="button" className="button button-primary button-block" onClick={onClose}>Fermer</button>
        </div>
        : <form className="auth-form dash-form" onSubmit={submit} noValidate>
          <fieldset className="withdraw-methods">
            <legend>Recevoir sur</legend>
            <div className="withdraw-method-list">{methods.map(m => <label key={m.id} className={method.id === m.id ? 'is-active' : ''}>
              <input type="radio" name="retrait-moyen" value={m.id} checked={method.id === m.id} onChange={() => pickMethod(m)} />
              <MethodLogo method={m} size={30} />
              <span><strong>{m.name}</strong><small>{m.network ? `${m.network} · ` : ''}{m.feePercent ? `frais ${m.feePercent.toLocaleString('fr-FR')} %` : 'sans frais'}</small></span></label>)}</div>
          </fieldset>
          <p className="field-hint">Solde en {currency === 'USD' ? 'dollars' : 'gourdes'} : <strong>{money(balance)}</strong> · retrait entre {money(method.min)} et {money(method.max)}.</p>
          {method.instruction && <p className="field-hint">{method.instruction}</p>}
          <Field label={`Montant (${currency === 'USD' ? 'USD' : 'HTG'})`} name="retrait-montant" inputMode={currency === 'USD' ? 'decimal' : 'numeric'} autoComplete="off" placeholder="0" error={errors.amount}
            value={currency === 'HTG' ? (amount ? amount.toLocaleString('fr-FR') : '') : raw}
            onChange={e => { const v = e.currentTarget.value; setRaw(currency === 'HTG' ? v.replace(/\D/g, '').slice(0, 9) : v.replace(/[^\d.,]/g, '').slice(0, 10)) }} />
          {crypto
            ? <Field label={`Adresse ${method.network || 'du portefeuille'}`} name="retrait-compte" icon={WalletIcon} autoComplete="off" spellCheck={false} maxLength={120} placeholder={method.network === 'TRC20' ? 'Commence par T…' : ''} error={errors.account}
                hint={method.network ? `Vérifiez bien le réseau : uniquement ${method.network}. Un envoi sur une mauvaise adresse est perdu.` : undefined}
                value={account} onChange={e => { const v = e.currentTarget.value; setAccount(v); setErrors(er => ({ ...er, account: '' })) }} />
            : <>
              <Field label="Numéro du compte qui reçoit" name="retrait-compte" icon={Hash} inputMode="tel" autoComplete="off" maxLength={40} placeholder="Ex. 3X XX XX XX" error={errors.account}
                value={account} onChange={e => { const v = e.currentTarget.value; setAccount(v); setErrors(er => ({ ...er, account: '' })) }} />
              <Field label="Nom inscrit sur ce compte" name="retrait-nom" icon={UserRound} autoComplete="name" maxLength={100} error={errors.accountName}
                value={accountName} onChange={e => { const v = e.currentTarget.value; setAccountName(v) }} />
            </>}
          <div className="withdraw-qr">
            <p className="withdraw-qr-label"><QrCode size={16} aria-hidden="true" /> QR code du compte <span className="optional">(facultatif)</span></p>
            {qr ? <div className="withdraw-qr-preview"><img src={qr} alt="QR code ajouté" /><button type="button" className="chip chip-danger" onClick={() => setQr('')}><Trash2 size={14} aria-hidden="true" /> Retirer</button></div>
              : <button type="button" className="chip" onClick={() => qrInput.current?.click()}><ImagePlus size={14} aria-hidden="true" /> Ajouter le QR code</button>}
            <input ref={qrInput} type="file" accept="image/*" hidden onChange={e => { void pickQr(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
            {errors.qr && <p className="field-error">{errors.qr}</p>}
          </div>
          {amount > 0 && <dl className="withdraw-recap">
            <div><dt>Montant retiré du solde</dt><dd>{money(amount)}</dd></div>
            <div><dt>Frais ({method.feePercent.toLocaleString('fr-FR')} %)</dt><dd>− {money(fee)}</dd></div>
            <div className="is-total"><dt>Vous recevez</dt><dd>{money(received)}</dd></div>
          </dl>}
          {sendError && <p className="form-error" role="alert">{sendError}</p>}
          <div className="form-actions">
            <button type="button" className="button button-ghost" onClick={onClose} disabled={busy}>Annuler</button>
            <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer la demande'}</button>
          </div>
        </form>}
    </div>
    <button type="button" className="quote-close" aria-label="Fermer" disabled={busy} onClick={onClose}><X size={20} aria-hidden="true" /></button>
  </dialog>
}
