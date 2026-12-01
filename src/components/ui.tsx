import { useState } from 'react'
import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, MessageCircle } from 'lucide-react'
import type { Service } from '../data/services'

export const phones = [['50939431714', '+509 3943 1714'], ['50943722419', '+509 4372 2419']] as const
export const whatsapp = (message = 'Bonjour Genius Agency, je souhaite discuter de mon projet.', phone: string = phones[0][0]) => `https://wa.me/${phone}?text=${encodeURIComponent(message)}`

// The logo is always shown next to the "Genius Agency" name or inside a labelled link,
// so the image itself is decorative (alt="") to avoid screen readers announcing the name twice.
// Right-sized files: 120px for the header (2x of 57px), 480px for large placements.
export function Logo({ hero = false, dark = true }: { hero?: boolean; dark?: boolean }) {
  const [failed, setFailed] = useState(false)
  const base = import.meta.env.BASE_URL
  return <span className={`logo ${hero ? 'logo-hero' : ''}`}>
    {failed ? <span aria-hidden="true" className="monogram"><b>G</b><b>A</b></span> :
      <img src={`${base}${hero ? 'logo-480.png' : 'logo-120.png'}`} srcSet={hero ? `${base}logo-480.png 480w, ${base}logo.png 900w` : undefined}
        sizes={hero ? '(max-width: 767px) 200px, 360px' : undefined} alt="" width={hero ? 450 : 57} height={hero ? 332 : 42}
        loading={dark || hero ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />}
  </span>
}

export function GlassCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass card ${className}`} onPointerMove={(event) => {
    if (event.pointerType !== 'mouse') return
    const bounds = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--mx', `${event.clientX - bounds.left}px`)
    event.currentTarget.style.setProperty('--my', `${event.clientY - bounds.top}px`)
  }}>{children}</div>
}

export function Section({ id, label, title, description, children, heading = 'h2' }: { id: string; label?: string; title: string; description?: string; children: ReactNode; heading?: 'h1' | 'h2' }) {
  const reduced = useReducedMotion()
  const Heading = heading
  return <section id={id} className={`shell section ${heading === 'h1' ? 'page-head' : ''}`} aria-labelledby={`${id}-titre`}>
    <motion.header className="section-head" initial={reduced || heading === 'h1' ? false : { opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: reduced ? 0 : .45 }}>
      {label && <span className="eyebrow">{label}</span>}<Heading id={`${id}-titre`}>{title}</Heading>{description && <p>{description}</p>}
    </motion.header>
    {children}
  </section>
}

export function ServiceCard({ service, category }: { service: Service; category: string }) {
  const { name, description, icon: Icon, price, bullets } = service
  return <GlassCard className="service-card"><span className="tile-icon"><Icon aria-hidden="true" /></span><h3>{name}</h3><p>{description}</p>
    {bullets && <ul className="service-bullets">{bullets.map(item => <li key={item}>{item}</li>)}</ul>}
    <span className="price-tag">{price ?? 'Prix sur demande'}</span>
    <a className="text-link" href={whatsapp(`Bonjour Genius Agency, je souhaite commander « ${name} » (${category}). Pouvez-vous me préciser le prix et les modalités ?`)} aria-label={`Commander : ${name}`}>Commander sur WhatsApp <ArrowUpRight size={15} aria-hidden="true" /></a>
  </GlassCard>
}

export function WhatsAppButton({ floating = false, children }: { floating?: boolean; children?: ReactNode }) {
  return <a className={floating ? 'float-whatsapp' : 'button button-glass'} href={whatsapp()} aria-label={floating ? 'Contacter Genius Agency sur WhatsApp' : undefined}><MessageCircle aria-hidden="true" size={floating ? 23 : 19} />{children}</a>
}
