import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { loadServiceThumb } from '../lib/service-images'
import { homeDefaults, useHomeImages } from '../lib/media'
import type { HomeSlot } from '../lib/media'

export type DomainCard = { key: string; slot: HomeSlot; title: string; text: string; items: string[]; link: string; cta: string; icon?: LucideIcon }

// Home page "Domaines d'expertise": photo on top (16:9), short text, same height on each row.
// The photo is the one chosen in the admin ("Gestion des images"), otherwise the built-in visual.
export function DomainCards({ cards }: { cards: DomainCard[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setNear(true); return }
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setNear(true); io.disconnect() } }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const custom = useHomeImages(near)
  return <div className="domain-grid" ref={ref}>{cards.map(card => {
    const fallback = homeDefaults[card.slot]
    const chosen = custom[card.slot]
    const Icon = card.icon
    return <article key={card.key} className="domain-card">
      <a className="domain-media" href={card.link} tabIndex={-1} aria-hidden="true">
        {chosen || fallback ? <CardImage key={chosen?.src ?? 'default'} src={chosen?.src ?? fallback!.src} fallback={fallback?.src ?? chosen!.src}
          alt={chosen?.alt || fallback?.alt || ''} position={chosen ? '50% 50%' : fallback!.position} />
          : <span className="domain-icon">{Icon && <Icon aria-hidden="true" />}</span>}
      </a>
      <div className="domain-body">
        <h3>{card.title}</h3>
        <p>{card.text}</p>
        {card.items.length > 0 && <ul className="domain-items">{card.items.map(i => <li key={i}>{i}</li>)}</ul>}
        <a className="text-link" href={card.link} aria-label={`${card.cta} : ${card.title}`}>{card.cta} <ArrowRight size={16} aria-hidden="true" /></a>
      </div>
    </article>
  })}</div>
}

// Fixed 16:9 box (no layout shift), lazy loading, and the default visual if the image fails.
function CardImage({ src, fallback, alt, position }: { src: string; fallback: string; alt: string; position: string }) {
  const [current, setCurrent] = useState(src)
  const [loaded, setLoaded] = useState(false)
  const img = useRef<HTMLImageElement>(null)
  // Image already loaded before React attached its handlers (pre-rendered page): show it.
  useEffect(() => { if (img.current?.complete && img.current.naturalWidth > 0) setLoaded(true) }, [current])
  return <img ref={img} src={current} alt={alt} width={640} height={360} loading="lazy" decoding="async"
    className={loaded ? 'is-loaded' : undefined} style={{ objectPosition: position }}
    onLoad={() => setLoaded(true)} onError={() => { if (current !== fallback) setCurrent(fallback) }} />
}

// "Services populaires": the service image chosen in the admin instead of the icon, loaded only
// when the card comes near the screen (one small document per card).
export function PopularVisual({ id, icon: Icon }: { id: string; icon: LucideIcon }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [thumb, setThumb] = useState('')
  useEffect(() => {
    const el = ref.current
    if (!el || !id) return
    let alive = true
    const load = () => { void loadServiceThumb(id).then(t => { if (alive) setThumb(t) }) }
    if (!('IntersectionObserver' in window)) { load(); return () => { alive = false } }
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { io.disconnect(); load() } }, { rootMargin: '400px 0px' })
    io.observe(el)
    return () => { alive = false; io.disconnect() }
  }, [id])
  return <span ref={ref} className={thumb ? 'popular-visual has-image' : 'tile-icon'}>
    {thumb ? <img src={thumb} alt="" width={56} height={56} decoding="async" /> : <Icon aria-hidden="true" />}
  </span>
}