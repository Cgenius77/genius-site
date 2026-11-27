import type { OrderStatus } from '../lib/store'

const statusLabel: Record<OrderStatus, string> = { pending: 'En vérification', paid: 'Validée', rejected: 'Refusée' }

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`status status-${status}`}>{statusLabel[status]}</span>
}
