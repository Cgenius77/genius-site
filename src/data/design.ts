import { Fingerprint, IdCard, Megaphone, MonitorSmartphone } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { categories } from './services'
import type { Service } from './services'

// Groups shown as accordions in the "Design et création digitale" section.
// Services keep their description/icon from src/data/services.ts (matched by name).
export const designGroupIds = ['identite', 'supports', 'publicite', 'digital'] as const
export type DesignGroupId = typeof designGroupIds[number]
export type DesignGroup = { id: DesignGroupId; title: string; summary: string; icon: LucideIcon; services: Service[] }

const groups: { id: DesignGroupId; title: string; summary: string; icon: LucideIcon; names: string[] }[] = [
  { id: 'identite', title: 'Identité visuelle', summary: 'Un logo et une image de marque reconnaissables.', icon: Fingerprint, names: ['Création de logo', 'Branding'] },
  { id: 'supports', title: 'Supports professionnels', summary: 'Des supports imprimés soignés pour votre activité.', icon: IdCard, names: ['Cartes de visite et badges', 'Calendriers et étiquettes'] },
  { id: 'publicite', title: 'Design publicitaire', summary: 'Des visuels qui font connaître vos offres et vos événements.', icon: Megaphone, names: ['Flyers publicitaires', 'Affiches promotionnelles', 'Bannières et roll-up'] },
  { id: 'digital', title: 'Création digitale', summary: 'Des visuels pensés pour le web, les réseaux et la musique.', icon: MonitorSmartphone, names: ['Pochettes musicales', 'Visuels pour réseaux sociaux'] },
]

const designServices = categories.find(c => c.id === 'design')?.services ?? []

export const designGroups: DesignGroup[] = groups.map(({ names, ...group }) => ({
  ...group,
  services: names.map(name => designServices.find(s => s.name === name)).filter((s): s is Service => Boolean(s)),
}))

export const designGroupTitle = (id: string) => groups.find(g => g.id === id)?.title ?? id
