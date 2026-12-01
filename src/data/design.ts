import { Fingerprint, IdCard, Megaphone, MonitorSmartphone } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Service } from './services'

// Groups shown as accordions in the "Design et création digitale" section.
// Each design service carries its `group` (built-in catalogue or admin).
export const designGroupIds = ['identite', 'supports', 'publicite', 'digital'] as const
export type DesignGroupId = typeof designGroupIds[number]
export type DesignGroupMeta = { id: DesignGroupId; title: string; summary: string; icon: LucideIcon }
export type DesignGroup = DesignGroupMeta & { services: Service[] }

export const designGroups: DesignGroupMeta[] = [
  { id: 'identite', title: 'Identité visuelle', summary: 'Un logo et une image de marque reconnaissables.', icon: Fingerprint },
  { id: 'supports', title: 'Supports professionnels', summary: 'Des supports imprimés soignés pour votre activité.', icon: IdCard },
  { id: 'publicite', title: 'Design publicitaire', summary: 'Des visuels qui font connaître vos offres et vos événements.', icon: Megaphone },
  { id: 'digital', title: 'Création digitale', summary: 'Des visuels pensés pour le web, les réseaux et la musique.', icon: MonitorSmartphone },
]

// Design services split by group; a service without group goes to "Création digitale".
export const groupDesignServices = (services: Service[]): DesignGroup[] =>
  designGroups.map(g => ({ ...g, services: services.filter(s => (s.group ?? 'digital') === g.id) }))

export const designGroupTitle = (id: string) => designGroups.find(g => g.id === id)?.title ?? id
