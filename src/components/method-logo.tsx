import type { PaymentMethod } from '../lib/payments'

// Logo uploaded by the admin, or a coloured badge with the initials while no logo is set.
export function MethodLogo({ method, size = 40 }: { method: Pick<PaymentMethod, 'name' | 'logo' | 'color'>; size?: number }) {
  if (method.logo) return <img className="method-logo" src={method.logo} alt="" width={size} height={size} style={{ width: size, height: size }} />
  const initials = method.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?'
  return <span className="method-logo is-badge" aria-hidden="true" style={{ width: size, height: size, background: method.color, fontSize: size * 0.36 }}>{initials}</span>
}
