import { ArrowUpRight } from 'lucide-react'
import type { Service } from '../data/services'
import { whatsapp } from './ui'

// Compact rows (icon, name, short description, WhatsApp order button) instead of large cards.
export function CompactServices({ services, category }: { services: Service[]; category: string }) {
  return <ul className="acc-services compact-services">{services.map(service => <li key={service.name}>
    <span className="acc-service-icon"><service.icon size={18} aria-hidden="true" /></span>
    <div className="acc-service-text"><strong>{service.name}</strong><p>{service.description}</p></div>
    <a className="acc-order" href={whatsapp(`Bonjour Genius Agency, je souhaite commander « ${service.name} » (${category}). Pouvez-vous me préciser le prix et les modalités ?`)} aria-label={`Commander ${service.name} sur WhatsApp`}>
      <span className="order-label">Commander</span> <ArrowUpRight size={15} aria-hidden="true" />
    </a>
  </li>)}</ul>
}
