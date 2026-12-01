import { useEffect, useState } from 'react'

// Hash-based routing (#/services, #/formations…) so the site works on any static host without server rewrites.
export const routes = ['accueil', 'services', 'formations', 'affiliation', 'contact', 'inscription', 'connexion', 'compte', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'formation', 'cours', 'verification', 'depot', 'confidentialite', 'conditions', 'mentions-legales'] as const
export type Route = typeof routes[number]

export const navLinks: [label: string, route: Route][] = [
  ['Accueil', 'accueil'], ['Services', 'services'], ['Formations', 'formations'], ['Affiliation', 'affiliation'], ['Contact', 'contact'],
]

export const href = (route: Route) => route === 'accueil' ? '#/' : `#/${route}`

const segments = () => window.location.hash.replace(/^#\/?/, '').split('/')

function parse(): Route {
  const [path] = segments()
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
