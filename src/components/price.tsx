import { Tag } from 'lucide-react'
import { discountPercent, effectivePrice, formatPrice, isPromoActive } from '../lib/formations'
import type { Formation } from '../lib/formations'

// Price display shared by cards, detail page and checkout: normal price, or
// special price + crossed-out normal price + "-X %" badge (+ label / end date when given).
export function PriceDisplay({ formation, size = 'md', showDetails = false }: { formation: Formation; size?: 'md' | 'lg'; showDetails?: boolean }) {
  const promo = isPromoActive(formation)
  const current = formatPrice(effectivePrice(formation), formation.currency)
  if (!promo) return <span className={`price-display is-${size}`}><span className={`price-now ${formation.price === null ? 'is-muted' : ''}`}>{current}</span></span>
  return <span className={`price-display is-${size} is-promo`}>
    <span className="price-row">
      <span className="price-now">{current}</span>
      <s className="price-old" aria-label={`Prix normal ${formatPrice(formation.price, formation.currency)}`}>{formatPrice(formation.price, formation.currency)}</s>
      <span className="price-badge">−{discountPercent(formation)} %</span>
    </span>
    {(formation.promoLabel || (showDetails && formation.promoEnds)) && <span className="price-label"><Tag size={13} aria-hidden="true" />
      {formation.promoLabel || 'Prix spécial'}{showDetails && formation.promoEnds ? ` · jusqu’au ${new Date(formation.promoEnds).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : ''}</span>}
  </span>
}
