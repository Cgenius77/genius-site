import { useState } from 'react'
import { Images, Maximize2 } from 'lucide-react'
import type { Service } from '../data/services'
import { loadServiceImage } from '../lib/service-images'
import { loadMediaFull, loadMediaPreviews } from '../lib/media'
import { Lightbox } from './lightbox'

type ViewerItem = { id: string; thumb: string; caption: string }

// Left side of a service row: the service image (click = large view) when the admin added one,
// otherwise the service icon. With extra images (gallery), a "N photos" badge opens them all.
export function ServiceVisual({ service, thumb }: { service: Service; thumb?: string }) {
  const [items, setItems] = useState<ViewerItem[] | null>(null)
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(false)
  const gallery = service.id ? service.gallery ?? [] : []
  const main = thumb && service.id ? { id: `service:${service.id}`, thumb, caption: service.name } : null
  const count = (main ? 1 : 0) + gallery.length

  const open = async () => {
    if (!gallery.length) { if (main) { setIndex(0); setItems([main]) } return }
    setLoading(true)
    const extra = await loadMediaPreviews(gallery).catch(() => [])
    setLoading(false)
    setIndex(0); setItems([...(main ? [main] : []), ...extra.map(e => ({ ...e, caption: e.caption || service.name }))])
  }
  const load = (id: string) => id.startsWith('service:') ? loadServiceImage(id.slice(8)) : loadMediaFull(id)
  const viewer = items && items.length > 0 && <Lightbox items={items} index={index} onIndex={setIndex} onClose={() => setItems(null)} load={load} />

  if (!main && !gallery.length) return <span className="acc-service-icon"><service.icon size={18} aria-hidden="true" /></span>
  if (!main) return <>
    <button type="button" className="service-thumb is-icon" onClick={() => void open()} aria-label={`Voir les ${gallery.length} photos : ${service.name}`} aria-busy={loading}>
      <service.icon size={22} aria-hidden="true" />
      <span className="service-thumb-count"><Images size={11} aria-hidden="true" />{gallery.length}</span>
    </button>
    {viewer}
  </>
  return <>
    <button type="button" className="service-thumb" onClick={() => void open()} aria-label={count > 1 ? `Voir les ${count} photos : ${service.name}` : `Agrandir l’image : ${service.name}`} aria-busy={loading}>
      <img src={thumb} alt="" width={64} height={64} loading="lazy" decoding="async" />
      {count > 1
        ? <span className="service-thumb-count"><Images size={11} aria-hidden="true" />{count}</span>
        : <span className="service-thumb-zoom" aria-hidden="true"><Maximize2 size={12} /></span>}
    </button>
    {viewer}
  </>
}
