import { useEffect, useState } from 'react'

// Hash-based routing (#/services, #/formations…) so the site works on any static host without server rewrites.
export const routes = ['accueil', 'services', 'formations', 'affiliation', 'contact', 'inscription', 'connexion', 'compte', 'paiement', 'admin'] as const
export type Route = typeof routes[number]

export const navLinks: [label: string, route: Route][] = [
  ['Accueil', 'accueil'], ['Services', 'services'], ['Formations', 'formations'], ['Affiliation', 'affiliation'], ['Contact', 'contact'],
]

// The admin area is only reachable through a private path set in .env.local (VITE_ADMIN_PATH).
// It is never linked from the public site. Note: this hides the page; actual protection comes
// from the admin role check and the Firestore rules.
const ADMIN_PATH = String(import.meta.env.VITE_ADMIN_PATH ?? '').trim()

export const href = (route: Route) => route === 'accueil' ? '#/' : route === 'admin' ? `#/${ADMIN_PATH}` : `#/${route}`

const segments = () => window.location.hash.replace(/^#\/?/, '').split('/')

function parse(): Route {
  const [path] = segments()
  if (ADMIN_PATH && path === ADMIN_PATH) return 'admin'
  if (path === 'admin') return 'accueil'
  return (routes as readonly string[]).includes(path) ? path as Route : 'accueil'
}

// Second hash segment, e.g. "#/paiement/canva" -> "canva".
export const routeParam = () => decodeURIComponent(segments()[1] ?? '')

export function useRoute() {
  const [route, setRoute] = useState<Route>(parse)
  const [, setTick] = useState(0)
  useEffect(() => {
    // tick forces a re-render when only the param changes (e.g. #/paiement/a -> #/paiement/b).
    const onChange = () => { setRoute(parse()); setTick(t => t + 1); window.scrollTo({ top: 0, behavior: 'instant' }) }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

// In-page jumps must not touch the hash, otherwise the router would leave the current page.
export function scrollToId(id: string) {
  const target = document.getElementById(id)
  if (!target) return
  target.scrollIntoView()
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
}
