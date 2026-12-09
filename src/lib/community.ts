import { useEffect, useState } from 'react'
import { firebaseReady } from './firebase-config'

// WhatsApp community shown in the "Communauté" tab of the Contact page, managed in the admin
// (Contenu du site → Communauté WhatsApp), one link at a time.
//   communityLinks/{id} : kind ('group' | 'channel'), title, description, url, order
export type CommunityKind = 'group' | 'channel'
export type CommunityLink = { id: string; kind: CommunityKind; title: string; description: string; url: string; order: number }

// Only real WhatsApp group invitations and channel links are accepted (same check in firestore.rules).
export const COMMUNITY_URL = /^https:\/\/(chat\.whatsapp\.com\/[A-Za-z0-9]+|(www\.)?whatsapp\.com\/channel\/[A-Za-z0-9]+)\/?$/
export const isCommunityUrl = (url: string) => COMMUNITY_URL.test(url.trim())
export const kindOfUrl = (url: string): CommunityKind | null => !isCommunityUrl(url) ? null : url.includes('chat.whatsapp.com') ? 'group' : 'channel'

export const toCommunityLink = (id: string, d: Record<string, unknown>): CommunityLink | null => {
  const url = String(d.url ?? '').trim()
  const kind = d.kind === 'group' || d.kind === 'channel' ? d.kind : null
  if (!kind || !isCommunityUrl(url)) return null
  return { id, kind, url, title: String(d.title ?? ''), description: String(d.description ?? ''), order: Number(d.order ?? 0) }
}

export function useCommunityLinks() {
  const [links, setLinks] = useState<CommunityLink[] | null>(null)
  useEffect(() => {
    if (!firebaseReady) { setLinks([]); return }
    let stop: (() => void) | undefined
    let alive = true
    void Promise.all([import('./firebase'), import('firebase/firestore')]).then(([{ db }, fs]) => {
      if (!db || !alive) { setLinks([]); return }
      stop = fs.onSnapshot(fs.collection(db, 'communityLinks'),
        snap => setLinks(snap.docs.map(d => toCommunityLink(d.id, d.data())).filter((l): l is CommunityLink => l !== null).sort((a, b) => a.order - b.order)),
        () => setLinks([]))
    }).catch(() => setLinks([]))
    return () => { alive = false; stop?.() }
  }, [])
  return links
}
