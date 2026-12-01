import { Clock, Tag } from 'lucide-react'

// Delivery time set in the admin for a service; nothing is shown when it is not configured.
export function DeliveryBadge({ value }: { value?: string }) {
  if (!value) return null
  return <span className="delivery-badge"><Clock size={13} aria-hidden="true" /> Délai : {value}</span>
}

// Price (set in the admin) and delivery time under a service name.
export function ServiceMeta({ price, delivery }: { price?: string; delivery?: string }) {
  if (!price && !delivery) return null
  return <span className="service-meta">
    {price && <span className="delivery-badge is-price"><Tag size={13} aria-hidden="true" /> {price}</span>}
    <DeliveryBadge value={delivery} />
  </span>
}
