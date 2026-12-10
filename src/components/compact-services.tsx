import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, ArrowUpRight, ChevronDown, Wallet } from 'lucide-react'
import { ServiceMeta } from './delivery'
import { serviceKey, useDeliveryTimes } from '../lib/site'
import type { Service } from '../data/services'
import { whatsapp } from './ui'
import { href } from '../router'
import { useServiceThumbs } from '../lib/service-images'
import { ServiceVisual } from './service-visual'
import { rechargeIdOf, useRecharges } from '../lib/recharges'
import type { Recharge } from '../lib/recharges'

// Compact rows (icon, name, short description, WhatsApp order button) instead of large cards.
// A service with `bullets` gets a "Détails" toggle that expands its list.
// withRecharges (category « Recharges et paiements »): a service whose name matches an open recharge (Wise, USDT…)
// opens its calculator; open recharges that are not in the catalogue are added at the end.
export function CompactServices({ services: base, category, withRecharges = false }: { services: Service[]; category: string; withRecharges?: boolean }) {
  const open = useRecharges()
  const recharges = withRecharges ? open ?? [] : []
  const words = (v: string) => ` ${v.split('-').join(' ')} `
  const match = (name: string) => recharges.find(r => words(serviceKey(name)).includes(words(rechargeIdOf(r.name))))
  const extra: Service[] = recharges.filter(r => !base.some(sv => match(sv.name)?.id === r.id))
    .map(r => ({ name: `Recharge ${r.name}`, description: r.description || `Rechargez votre compte ${r.name} en gourdes.`, icon: Wallet }))
  const services = [...base, ...extra]
  const delivery = useDeliveryTimes()
  const thumbs = useServiceThumbs()
  return <ul className={`acc-services compact-services ${services.length === 1 ? 'is-single' : ''}`}>
    {services.map(service => <CompactRow key={service.name} service={service} category={category} delivery={delivery?.[serviceKey(service.name)]} thumb={service.id ? thumbs[service.id] : undefined} recharge={match(service.name)} />)}
  </ul>
}

function CompactRow({ service, category, delivery, thumb, recharge }: { service: Service; category: string; delivery?: string; thumb?: string; recharge?: Recharge }) {
  const [open, setOpen] = useState(false)
  const reduced = useReducedMotion()
  const isMeru = serviceKey(service.name).includes('meru')
  const detailsId = `details-${service.name.replace(/\W+/g, '-').toLowerCase()}`
  return <li className={service.bullets ? 'has-details' : ''}>
    <div className="compact-main">
      <ServiceVisual service={service} thumb={thumb} />
      <div className="acc-service-text"><strong>{service.name}</strong><p>{service.description}</p><ServiceMeta price={isMeru || recharge ? 'Calcul automatique en HTG' : service.price} delivery={delivery} /></div>
      {recharge && !isMeru
        ? <a className="acc-order" href={href('recharge', recharge.id)} aria-label={`Recharger ${recharge.name} : calculateur en gourdes`}><span className="order-label">Recharger</span> <ArrowRight size={15} aria-hidden="true" /></a>
        : isMeru
        ? <a className="acc-order" href={href('recharge-meru')} aria-label="Recharger Meru : calculateur en gourdes"><span className="order-label">Recharger</span> <ArrowRight size={15} aria-hidden="true" /></a>
        : <a className="acc-order" href={whatsapp(`Bonjour Genius Agency, je souhaite commander « ${service.name} » (${category}). Pouvez-vous me préciser le prix et les modalités ?`)} aria-label={`Commander ${service.name} sur WhatsApp`}>
            <span className="order-label">Commander</span> <ArrowUpRight size={15} aria-hidden="true" />
          </a>}
    </div>
    {service.bullets && <>
      <button type="button" className="details-toggle" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen(o => !o)}>
        {open ? 'Masquer les détails' : 'Voir les détails'} <ChevronDown size={16} className="details-chevron" aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open && <motion.div id={detailsId} className="details-panel"
          initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}>
          <ul className="service-bullets">{service.bullets.map(item => <li key={item}>{item}</li>)}</ul>
        </motion.div>}
      </AnimatePresence>
    </>}
  </li>
}
