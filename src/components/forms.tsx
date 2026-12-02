import { useState } from 'react'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { Check, Eye, EyeOff } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Logo } from './ui'
import { href } from '../router'

// ---------- Stepper ----------
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return <ol className="stepper" aria-label={`Étape ${current + 1} sur ${steps.length}`}>
    {steps.map((label, index) => {
      const state = index < current ? 'done' : index === current ? 'current' : 'todo'
      return <li key={label} className={`step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
        <span className="step-dot">{state === 'done' ? <Check size={14} aria-hidden="true" /> : index + 1}</span>
        <span className="step-label">{label}</span>
      </li>
    })}
  </ol>
}

// ---------- Fields ----------
type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; icon?: LucideIcon; hint?: string; error?: string; end?: ReactNode }

export function Field({ label, icon: Icon, hint, error, end, id, name, ...input }: FieldProps) {
  const fieldId = id ?? `f-${name}`
  return <div className={`field ${error ? 'has-error' : ''}`}>
    <label htmlFor={fieldId}>{label}</label>
    <div className="field-control">
      {Icon && <Icon size={18} className="field-icon" aria-hidden="true" />}
      <input id={fieldId} name={name} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${fieldId}-msg` : undefined} {...input} />
      {end}
    </div>
    {(error || hint) && <p id={`${fieldId}-msg`} className={error ? 'field-error' : 'field-hint'}>{error || hint}</p>}
  </div>
}

export function PasswordField(props: Omit<FieldProps, 'type' | 'end'>) {
  const [visible, setVisible] = useState(false)
  return <Field {...props} type={visible ? 'text' : 'password'}
    end={<button type="button" className="field-toggle" onClick={() => setVisible(v => !v)} aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>} />
}

export function passwordStrength(value: string) {
  let score = 0
  if (value.length >= 8) score++
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++
  if (/\d/.test(value)) score++
  if (/[^A-Za-z0-9]/.test(value) || value.length >= 12) score++
  return { score, label: ['Trop court', 'Faible', 'Moyen', 'Bon', 'Excellent'][score] }
}

export function StrengthMeter({ value }: { value: string }) {
  if (!value) return null
  const { score, label } = passwordStrength(value)
  return <div className="strength" data-score={score}><div className="strength-bar"><span style={{ width: `${Math.max(score, 1) * 25}%` }} /></div><small>{label}</small></div>
}

// ---------- Auth layout ----------
const perks = ['Commandez et suivez vos services', 'Accédez à vos formations', 'Gérez vos commissions d’agent']

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return <section className="auth-wrap shell" aria-labelledby="auth-title">
    <aside className="auth-aside on-dark" aria-hidden="true">
      <Logo hero />
      <p className="auth-aside-title">Votre espace Genius Agency</p>
      <ul>{perks.map(perk => <li key={perk}><Check size={16} />{perk}</li>)}</ul>
    </aside>
    <div className="auth-panel">
      <a href={href('accueil')} className="auth-logo" aria-label="Accueil Genius Agency"><Logo /></a>
      <h1 id="auth-title">{title}</h1>
      <p className="auth-subtitle">{subtitle}</p>
      {children}
    </div>
  </section>
}
