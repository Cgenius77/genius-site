import { useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import { KeyRound, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'
import { Logo } from './ui'
import { signOutUser, useAuth } from '../lib/auth'
import { announceUnlocked, markPinReset, pinCall, pinMessage, setAuthNotice } from '../lib/pin'
import { href, navigate } from '../router'

export const PIN_LEN = 4

// Four boxes, digits only, masked, numeric keypad on phones; moves to the next box, Backspace goes back.
export function PinBoxes({ value, onChange, onComplete, disabled, shake, label, autoFocus = true }: {
  value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; shake?: boolean; label: string; autoFocus?: boolean
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const digits = Array.from({ length: PIN_LEN }, (_, i) => value[i] ?? '')
  useEffect(() => { if (autoFocus && !disabled) boxes.current[Math.min(value.length, PIN_LEN - 1)]?.focus() }, [autoFocus, disabled, value.length])
  const commit = (next: string) => {
    const v = next.replace(/\D/g, '').slice(0, PIN_LEN)
    onChange(v)
    if (v.length === PIN_LEN) onComplete?.(v)
  }
  const setAt = (i: number, raw: string) => {
    const clean = raw.replace(/\D/g, '')
    if (!clean) return
    // Typing in a box replaces from there (correcting a digit), extra digits flow to the next boxes.
    commit((value.slice(0, i) + clean).slice(0, PIN_LEN))
  }
  const onKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') { e.preventDefault(); commit(value.slice(0, digits[i] ? i : Math.max(0, i - 1))) }
    if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus()
    if (e.key === 'ArrowRight' && i < PIN_LEN - 1 && digits[i]) boxes.current[i + 1]?.focus()
  }
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => { e.preventDefault(); commit(e.clipboardData.getData('text')) }
  return <div className={`pin-boxes${shake ? ' is-shaking' : ''}`} role="group" aria-label={label}>
    {digits.map((d, i) => <input key={i} ref={el => { boxes.current[i] = el }} className={`pin-box${d ? ' is-filled' : ''}`} type="password" inputMode="numeric" pattern="[0-9]*"
      autoComplete="off" maxLength={PIN_LEN} value={d} aria-label={`${label}, chiffre ${i + 1}`} disabled={disabled}
      onChange={e => setAt(i, e.currentTarget.value)} onKeyDown={onKey(i)} onPaste={onPaste}
      onFocus={e => { if (i > value.length) boxes.current[value.length]?.focus(); else e.currentTarget.select() }} />)}
  </div>
}

// Full-screen confirmation (about 1.2 s), then the caller continues.
export function PinSuccess({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const t = setTimeout(onDone, reduce ? 700 : 1250)
    return () => clearTimeout(t)
  }, [onDone])
  return <div className="pin-success" role="status" aria-live="assertive">
    <div className="pin-success-circle">
      <svg viewBox="0 0 52 52" aria-hidden="true"><path d="M15 27.5l7.2 7.2L37.5 19" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </div>
    <p className="pin-success-title">PIN validé</p>
    <p className="pin-success-sub">Bienvenue sur Genius Agency</p>
  </div>
}

// "PIN oublié ?": a full sign-in (password or Google) is required, then a new PIN is created.
export async function forgotPin() {
  markPinReset(true)
  setAuthNotice('Reconnectez-vous avec votre mot de passe ou Google pour créer un nouveau PIN.')
  await signOutUser().catch(() => {})
  markPinReset(true)
  navigate(href('connexion'))
}

// Shown instead of the whole site while the session is locked (reopening the app, 5 min of inactivity).
export function LockScreen() {
  const { user, lock, lockError } = useAuth()
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)
  const [ok, setOk] = useState(false)
  const first = (user?.displayName ?? '').trim().split(/\s+/)[0]

  const verify = async (value: string) => {
    if (!user || busy) return
    setBusy(true); setError('')
    const r = await pinCall(user, 'verify', { pin: value })
    setBusy(false)
    if (r.unlocked) { setOk(true); return }
    if (r.error === 'blocked' || r.error === 'auth') {
      setAuthNotice(pinMessage(r))
      await signOutUser().catch(() => {})
      navigate(href('connexion'))
      return
    }
    setPin('')
    setError(r.error === 'wrong' ? `${pinMessage(r)}${r.left && r.left <= 2 ? ` Encore ${r.left} essai${r.left > 1 ? 's' : ''}.` : ''}` : pinMessage(r))
    setShake(true); setTimeout(() => setShake(false), 450)
    navigator.vibrate?.(60)
  }
  const otherAccount = async () => { await signOutUser().catch(() => {}); navigate(href('connexion')) }

  if (ok) return <PinSuccess onDone={() => { navigate(href('compte'), { replace: true }); announceUnlocked() }} />

  return <section className="pin-screen" aria-labelledby="pin-lock-title">
    <div className="pin-card">
      <div className="pin-logo"><Logo /></div>
      <span className="pin-icon" aria-hidden="true"><ShieldCheck size={26} /></span>
      {first && <p className="pin-hello">Bon retour, {first}</p>}
      <h1 id="pin-lock-title">Entrez votre PIN</h1>
      <p className="pin-desc">Saisissez votre code à 4 chiffres pour continuer.</p>
      {lock === 'checking'
        ? <div className="pin-checking" role="status"><span className="pin-spinner" aria-hidden="true" />Vérification de la session…</div>
        : <>
          <PinBoxes value={pin} onChange={v => { setPin(v); if (error) setError('') }} onComplete={verify} disabled={busy} shake={shake} label="Code PIN" />
          <p className={error ? 'form-error pin-msg' : 'pin-msg'} role={error ? 'alert' : undefined}>{busy ? 'Vérification…' : error || (lockError ? pinMessage({ error: lockError }) : ' ')}</p>
          {lockError && !busy && <button type="button" className="pin-link" onClick={() => window.location.reload()}><RefreshCw size={15} aria-hidden="true" /> Réessayer</button>}
        </>}
      <div className="pin-actions">
        <button type="button" className="pin-link" onClick={() => void forgotPin()}><KeyRound size={15} aria-hidden="true" /> PIN oublié ?</button>
        <button type="button" className="pin-link is-muted" onClick={() => void otherAccount()}><LogOut size={15} aria-hidden="true" /> Se connecter avec un autre compte</button>
      </div>
    </div>
  </section>
}
