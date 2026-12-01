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

export type ServiceCategoryId = 'paiements' | 'marketing' | 'design'
export type ServiceDoc = {
  id: string; category: ServiceCategoryId; name: string; description: string; icon: string; price: string
  bullets: string[]; group: DesignGroupId | ''; order: number; published: boolean
}

const categoryIds = staticCategories.map(c => c.id) as ServiceCategoryId[]
export const toServiceDoc = (id: string, d: Record<string, unknown>): ServiceDoc => ({
  id,
  category: (categoryIds.includes(d.category as ServiceCategoryId) ? d.category : 'paiements') as ServiceCategoryId,
  name: String(d.name ?? ''), description: String(d.description ?? ''),
  icon: typeof d.icon === 'string' && serviceIcons[d.icon] ? d.icon : 'sparkles',
  price: String(d.price ?? ''),
  bullets: Array.isArray(d.bullets) ? d.bullets.map(String).filter(Boolean) : [],
  group: (designGroupIds as readonly string[]).includes(String(d.group)) ? d.group as DesignGroupId : '',
  order: Number(d.order ?? 0), published: d.published !== false,
})

const toService = (s: ServiceDoc): Service => ({
  id: s.id, name: s.name, description: s.description, icon: serviceIcons[s.icon] ?? Sparkles,
  price: s.price || undefined, bullets: s.bullets.length ? s.bullets : undefined, group: s.group || undefined,
})

export function buildCategories(docs: ServiceDoc[]): Category[] {
  return staticCategories.map(c => ({
    ...c, services: docs.filter(d => d.published && d.category === c.id).sort((a, b) => a.order - b.order).map(toService),
  }))
}

// Built-in catalogue converted to documents (used by the admin "import" button).
export function catalogueDocs(): Omit<ServiceDoc, 'id'>[] {
  return staticCategories.flatMap(c => c.services.map((s, i) => ({
    category: c.id as ServiceCategoryId, name: s.name, description: s.description, icon: iconKeyOf(s.icon), price: s.price ?? '',
    bullets: s.bullets ?? [], group: s.group ?? '', order: i + 1, published: true,
  })))
}

// Public site: one shared listener; Firebase is imported on demand (the home page stays light).
let cache: Category[] | null = null
const subscribers = new Set<(c: Category[]) => void>()
let started = false
function start() {
  if (started || !firebaseReady) return
  started = true
  void Promise.all([import('./firebase'), import('firebase/firestore')]).then(([{ db }, fs]) => {
    if (!db) return
    fs.onSnapshot(fs.query(fs.collection(db, 'services'), fs.where('published', '==', true)), snap => {
      const docs = snap.docs.map(d => toServiceDoc(d.id, d.data()))
      cache = docs.length ? buildCategories(docs) : null
      subscribers.forEach(fn => fn(cache ?? staticCategories))
    }, () => { /* keep the built-in catalogue */ })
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
