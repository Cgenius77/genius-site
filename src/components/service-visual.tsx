import { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import type { Service } from '../data/services'
import { loadServiceImage } from '../lib/service-images'
import { Lightbox } from './lightbox'

// Left side of a service row: the description image (click = large view) when the admin added one,
// otherwise the service icon.
export function ServiceVisual({ service, thumb }: { service: Service; thumb?: string }) {
  const [open, setOpen] = useState(false)
  if (!thumb || !service.id) return <span className="acc-service-icon"><service.icon size={18} aria-hidden="true" /></span>
  return <>
    <button type="button" className="service-thumb" onClick={() => setOpen(true)} aria-label={`Agrandir l’image : ${service.name}`}>
      <img src={thumb} alt="" width={64} height={64} loading="lazy" decoding="async" />
      <span className="service-thumb-zoom" aria-hidden="true"><Maximize2 size={12} /></span>
    </button>
    {open && <Lightbox items={[{ id: service.id, thumb, caption: service.name }]} index={0} onIndex={() => {}} onClose={() => setOpen(false)} load={loadServiceImage} />}
  </>
}
