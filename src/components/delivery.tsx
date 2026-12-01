import { Clock } from 'lucide-react'

// Delivery time set in the admin for a service; nothing is shown when it is not configured.
export function DeliveryBadge({ value }: { value?: string }) {
  if (!value) return null
  return <span className="delivery-badge"><Clock size={13} aria-hidden="true" /> Délai : {value}</span>
}
