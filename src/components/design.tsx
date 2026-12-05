import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, ChevronDown, ImageIcon, Maximize2 } from 'lucide-react'
import { groupDesignServices } from '../data/design'
import type { Service } from '../data/services'
import type { DesignGroup } from '../data/design'
import { useGallery } from '../lib/gallery'
import { Lightbox } from './lightbox'
import { whatsapp } from './ui'
import { ServiceMeta } from './delivery'
import { serviceKey, useDeliveryTimes } from '../lib/site'
import { useServiceThumbs } from '../lib/service-images'
import { ServiceVisual } from './service-visual'

const PLACEHOLDERS = 4

// "Design et création digitale": four accordion groups, all closed by default, one open at a time.
export function DesignAccordion({ services }: { services: Service[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const delivery = useDeliveryTimes()
  return <div className="design-accordion">
    {groupDesignServices(services).filter(g => g.services.length > 0).map((group, index) => <AccordionItem key={group.id} group={group} index={index} open={open === group.id} delivery={delivery ?? {}}
      onToggle={() => setOpen(current => current === group.id ? null : group.id)} />)}
  </div>
}

function AccordionItem({ group, index, open, onToggle, delivery }: { group: DesignGroup; index: number; open: boolean; onToggle: () => void; delivery: Record<string, string> }) {
  const reduced = useReducedMotion()
  const thumbs = useServiceThumbs()
  const panelId = `design-panel-${group.id}`
  const Icon = group.icon
  return <div className={`acc-item ${open ? 'is-open' : ''}`}>
    <h3 className="acc-heading">
      <button type="button" className="acc-trigger" aria-expanded={open} aria-controls={panelId} id={`design-trigger-${group.id}`} onClick={onToggle}>
        <span className="acc-index">0{index + 1}</span>
        <span className="tile-icon acc-icon"><Icon aria-hidden="true" /></span>
        <span className="acc-text"><span className="acc-title">{group.title}</span><span className="acc-summary">{group.summary}</span></span>
        <span className="acc-count">{group.services.length} services</span>
        <ChevronDown className="acc-chevron" size={20} aria-hidden="true" />
      </button>
    </h3>
    <AnimatePresence initial={false}>
      {open && <motion.div id={panelId} role="region" aria-labelledby={`design-trigger-${group.id}`} className="acc-panel"
        initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
        transition={{ duration: reduced ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}>
        <div className="acc-body">
          <ul className="acc-services">{group.services.map(service => <li key={service.name}>
            <ServiceVisual service={service} thumb={service.id ? thumbs[service.id] : undefined} />
            <div className="acc-service-text"><strong>{service.name}</strong><p>{service.description}</p><ServiceMeta price={service.price} delivery={delivery[serviceKey(service.name)]} /></div>
            <a className="acc-order" href={whatsapp(`Bonjour Genius Agency, je souhaite commander « ${service.name} » (Design et création). Pouvez-vous me préciser le prix et les modalités ?`)} aria-label={`Commander ${service.name} sur WhatsApp`}>
              Commander <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </li>)}</ul>
          <Gallery group={group} />
        </div>
      </motion.div>}
    </AnimatePresence>
  </div>
}

function Gallery({ group }: { group: DesignGroup }) {
  const { items, loading } = useGallery(group.id, true)
  const [viewing, setViewing] = useState<number | null>(null)
  return <div className="acc-gallery">
    <p className="acc-gallery-title">Réalisations</p>
    {items.length > 0
      ? <div className="gallery-grid">{items.map((item, i) => <button key={item.id} type="button" className="gallery-thumb" onClick={() => setViewing(i)} aria-label={`Agrandir : ${item.caption || `réalisation ${i + 1}`}`}>
          <img src={item.thumb} alt={item.caption || `Réalisation ${group.title}`} loading="lazy" decoding="async" />
          <span className="gallery-zoom" aria-hidden="true"><Maximize2 size={16} /></span>
        </button>)}</div>
      : <div className="gallery-grid" aria-label={loading ? 'Chargement des réalisations' : 'Réalisations bientôt disponibles'}>
          {Array.from({ length: PLACEHOLDERS }, (_, i) => <div key={i} className={`gallery-placeholder ${loading ? 'is-loading' : ''}`}>
            {!loading && <><ImageIcon size={22} aria-hidden="true" /><span>Bientôt disponible</span></>}
          </div>)}
        </div>}
    {viewing !== null && <Lightbox items={items} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />}
  </div>
}
