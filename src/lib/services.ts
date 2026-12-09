import { useEffect, useState } from 'react'
import { ArrowLeftRight, Calendar, Camera, Code, Contact, CreditCard, FileImage, Fingerprint, Flag, Gift, Globe, Images, Megaphone, Music, Palette, PenTool, ShoppingBag, Smartphone, Sparkles, Target, Users, Video, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { categories as staticCategories } from '../data/services'
import type { Category, Service } from '../data/services'
import { designGroupIds } from '../data/design'
import type { DesignGroupId } from '../data/design'
import { firebaseReady } from './firebase-config'

// Services managed from the admin (collection `services`).
//   services/{id} : category, name, description, icon (key of serviceIcons), price ('' = on request),
//                   bullets[], group (design sub-group), order, published
// Category titles/descriptions stay in src/data/services.ts. While the collection is empty
// (before the admin imports the catalogue), the site shows the built-in catalogue.

export const serviceIcons: Record<string, LucideIcon> = {
  smartphone: Smartphone, wallet: Wallet, exchange: ArrowLeftRight, gift: Gift, card: CreditCard, users: Users, globe: Globe,
  target: Target, megaphone: Megaphone, pen: PenTool, fingerprint: Fingerprint, contact: Contact, music: Music, flag: Flag,
  calendar: Calendar, image: FileImage, images: Images, palette: Palette, sparkles: Sparkles, bag: ShoppingBag, camera: Camera,
  video: Video, code: Code,
}
export const iconLabels: Record<string, string> = {
  smartphone: 'Téléphone', wallet: 'Portefeuille', exchange: 'Échange', gift: 'Cadeau', card: 'Carte', users: 'Personnes', globe: 'Web',
  target: 'Cible', megaphone: 'Mégaphone', pen: 'Plume', fingerprint: 'Empreinte', contact: 'Carte de visite', music: 'Musique', flag: 'Bannière',
  calendar: 'Calendrier', image: 'Image', images: 'Images', palette: 'Palette', sparkles: 'Étincelles', bag: 'Sac', camera: 'Appareil photo',
  video: 'Vidéo', code: 'Code',
}
export const iconKeyOf = (icon: LucideIcon) => Object.keys(serviceIcons).find(k => serviceIcons[k] === icon) ?? 'sparkles'

// Built-in categories (src/data/services.ts) + categories created in the admin (serviceCategories).
export type ServiceCategoryId = string
export const builtInCategoryIds = ['paiements', 'marketing', 'design']

// serviceCategories/{id} : title, short (menu label), description, icon (key of serviceIcons), order, published,
// home (also shown as a "pôle" card in the "Domaines d'expertise" section of the home page)
export type CategoryDoc = { id: string; title: string; short: string; description: string; icon: string; order: number; published: boolean; home: boolean }
export const toCategoryDoc = (id: string, d: Record<string, unknown>): CategoryDoc => ({
  id, title: String(d.title ?? ''), short: String(d.short ?? d.title ?? ''), description: String(d.description ?? ''),
  icon: typeof d.icon === 'string' && serviceIcons[d.icon] ? d.icon : 'sparkles', order: Number(d.order ?? 0), published: d.published !== false, home: d.home === true,
})
export type ServiceDoc = {
  id: string; category: ServiceCategoryId; name: string; description: string; icon: string; price: string
  bullets: string[]; group: DesignGroupId | ''; order: number; published: boolean
  gallery: string[]  // extra images (library ids, media/{id}), shown in the service's photo viewer
}

export const toServiceDoc = (id: string, d: Record<string, unknown>): ServiceDoc => ({
  id,
  category: typeof d.category === 'string' && /^[a-z0-9-]{2,40}$/.test(d.category) ? d.category : 'paiements',
  name: String(d.name ?? ''), description: String(d.description ?? ''),
  icon: typeof d.icon === 'string' && serviceIcons[d.icon] ? d.icon : 'sparkles',
  price: String(d.price ?? ''),
  bullets: Array.isArray(d.bullets) ? d.bullets.map(String).filter(Boolean) : [],
  group: (designGroupIds as readonly string[]).includes(String(d.group)) ? d.group as DesignGroupId : '',
  order: Number(d.order ?? 0), published: d.published !== false,
  gallery: Array.isArray(d.gallery) ? d.gallery.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 12) : [],
})

const toService = (s: ServiceDoc): Service => ({
  id: s.id, name: s.name, description: s.description, icon: serviceIcons[s.icon] ?? Sparkles,
  price: s.price || undefined, bullets: s.bullets.length ? s.bullets : undefined, group: s.group || undefined, gallery: s.gallery.length ? s.gallery : undefined,
})

export function buildCategories(docs: ServiceDoc[], custom: CategoryDoc[] = []): Category[] {
  const servicesOf = (id: string) => docs.filter(d => d.published && d.category === id).sort((a, b) => a.order - b.order).map(toService)
  const extra = custom.filter(c => c.published && !builtInCategoryIds.includes(c.id)).sort((a, b) => a.order - b.order)
    .map(c => ({ id: c.id, short: c.short || c.title, title: c.title, description: c.description, icon: serviceIcons[c.icon] ?? Sparkles, services: servicesOf(c.id), home: c.home }))
    .filter(c => c.services.length > 0)
  return [...staticCategories.map(c => ({ ...c, services: servicesOf(c.id) })), ...extra]
}

// Built-in catalogue converted to documents (used by the admin "import" button).
export function catalogueDocs(): Omit<ServiceDoc, 'id'>[] {
  return staticCategories.flatMap(c => c.services.map((s, i) => ({
    category: c.id as ServiceCategoryId, name: s.name, description: s.description, icon: iconKeyOf(s.icon), price: s.price ?? '',
    bullets: s.bullets ?? [], group: s.group ?? '', order: i + 1, published: true, gallery: [],
  })))
}

// Public site: one shared listener; Firebase is imported on demand (the home page stays light).
let cache: Category[] | null = null
let serviceDocs: ServiceDoc[] = []
let customCategories: CategoryDoc[] = []
const subscribers = new Set<(c: Category[]) => void>()
let started = false
function start() {
  if (started || !firebaseReady) return
  started = true
  void Promise.all([import('./firebase'), import('firebase/firestore')]).then(([{ db }, fs]) => {
    if (!db) return
    const publish = () => {
      cache = serviceDocs.length ? buildCategories(serviceDocs, customCategories) : null
      subscribers.forEach(fn => fn(cache ?? staticCategories))
    }
    fs.onSnapshot(fs.query(fs.collection(db, 'services'), fs.where('published', '==', true)), snap => {
      serviceDocs = snap.docs.map(d => toServiceDoc(d.id, d.data())); publish()
    }, () => { /* keep the built-in catalogue */ })
    fs.onSnapshot(fs.query(fs.collection(db, 'serviceCategories'), fs.where('published', '==', true)), snap => {
      customCategories = snap.docs.map(d => toCategoryDoc(d.id, d.data())); publish()
    }, () => { /* built-in categories only */ })
  }).catch(() => { /* offline: built-in catalogue */ })
}

export function useServiceCategories() {
  const [categories, setCategories] = useState<Category[]>(cache ?? staticCategories)
  useEffect(() => {
    subscribers.add(setCategories)
    start()
    if (cache) setCategories(cache)
    return () => { subscribers.delete(setCategories) }
  }, [])
  return categories
}
