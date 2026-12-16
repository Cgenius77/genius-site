import { useEffect, useState } from 'react'

// Real URLs (/services, /formation/canva…) with the History API. Firebase Hosting rewrites every
// unknown path to index.html (firebase.json). Old "#/…" links are converted on load (migrateHashUrl).
export const routes = ['accueil', 'services', 'formations', 'affiliation', 'contact', 'devis', 'recharge-meru', 'recharge', 'inscription', 'connexion', 'compte', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'formation', 'cours', 'examen', 'certificat', 'verification', 'verifier-email', 'depot', 'moncash', 'confidentialite', 'conditions', 'mentions-legales', 'creer-pin', 'completer-profil', 'guide'] as const
export type Route = typeof routes[number]
// 'introuvable' = a path that matches no page (404).
export type CurrentRoute = Route | 'introuvable'

export const navLinks: [label: string, route: Route][] = [
  ['Accueil', 'accueil'], ['Services', 'services'], ['Formations', 'formations'], ['Affiliation', 'affiliation'], ['Contact', 'contact'],
]

export const href = (route: Route, param?: string) =>
  route === 'accueil' ? '/' : `/${route}${param ? `/${encodeURIComponent(param)}` : ''}`

const segments = () => window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')

function parse(): CurrentRoute {
  const [path] = segments()
  if (!path || path === 'index.html') return 'accueil'
  return (routes as readonly string[]).includes(path) ? path as Route : 'introuvable'
}

// Second path segment, e.g. "/paiement/canva" -> "canva".
export const routeParam = () => { try { return decodeURIComponent(segments()[1] ?? '') } catch { return '' } }

// "#/services" (old links, bookmarks, shared posts) -> "/services", without reloading.
export function migrateHashUrl() {
  const { hash, search } = window.location
  if (!hash.startsWith('#/')) return
  const path = `/${hash.slice(2)}`.replace(/\/+$/, '') || '/'
  window.history.replaceState(null, '', `${path}${search}`)
}

const CHANGE = 'genius:navigate'

export function navigate(to: string, { replace = false } = {}) {
  const url = new URL(to, window.location.origin)
  if (url.pathname === window.location.pathname && url.search === window.location.search) return
  window.history[replace ? 'replaceState' : 'pushState'](null, '', `${url.pathname}${url.search}`)
  window.dispatchEvent(new Event(CHANGE))
}

// Internal links stay plain <a href="/services">: clicks are handled here (no full reload),
// while middle-click, ctrl-click and "open in new tab" keep working natively.
function isInternal(anchor: HTMLAnchorElement) {
  if (anchor.target && anchor.target !== '_self') return false
  if (anchor.hasAttribute('download') || anchor.origin !== window.location.origin) return false
  const first = anchor.pathname.replace(/^\/+/, '').split('/')[0]
  return first === '' || (routes as readonly string[]).includes(first)
}
let clicksInstalled = false
function installLinkHandler() {
  if (clicksInstalled) return
  clicksInstalled = true
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const anchor = (event.target as Element | null)?.closest?.('a')
    if (!anchor || !anchor.getAttribute('href') || !isInternal(anchor)) return
    event.preventDefault()
    navigate(anchor.pathname + anchor.search)
  })
}

export function useRoute() {
  const [route, setRoute] = useState<CurrentRoute>(parse)
  const [, setTick] = useState(0)
  useEffect(() => {
    installLinkHandler()
    // tick forces a re-render when only the param changes (e.g. /paiement/a -> /paiement/b).
    const onNavigate = () => { setRoute(parse()); setTick(t => t + 1); window.scrollTo({ top: 0, behavior: 'instant' }) }
    const onBack = () => { setRoute(parse()); setTick(t => t + 1) }
    window.addEventListener(CHANGE, onNavigate)
    window.addEventListener('popstate', onBack)
    return () => { window.removeEventListener(CHANGE, onNavigate); window.removeEventListener('popstate', onBack) }
  }, [])
  return route
}

// In-page jumps: scroll to a section without changing the URL.
export function scrollToId(id: string) {
  const target = document.getElementById(id)
  if (!target) return
  target.scrollIntoView()
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
}
