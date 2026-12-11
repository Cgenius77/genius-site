// Scroll animation shared by the public site and the admin: cards, lists and section titles fade and
// slide in when they enter the screen (also when a tab or a page shows new ones). Nothing is hidden
// without JavaScript, and nothing moves for people who ask their device for reduced motion.
const SELECTOR = [
  '.section-head', '.page-head', '.glass', '.card', '.dash-card', '.domain-card', '.featured-item', '.stat-item', '.join-steps li',
  '.faq-list details', '.my-courses > li', '.academy-tiles > div', '.academy-list > li', '.cert-req-list > li', '.notif-list > li',
  '.fcard', '.formation-card', '.popular-card', '.why-list > li', '.process-card ol > li', '.case', '.kpi', '.order-list > li', '.service-income-list > li',
  '.section-more', '.footer-grid > *',
].join(',')
// Pictures get their own effect (fade + slight zoom), also inside an animated card. Logos and icons are left alone.
const IMG_SELECTOR = 'main img:not(.logo img):not([width="16"]):not([width="24"])'
const MAX_PER_BATCH = 60 // long lists: only the first ones are animated, the rest appear directly

export function startReveal() {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const seen = new WeakSet<Element>()
  const io = new IntersectionObserver(entries => {
    let i = 0
    for (const e of entries) {
      if (!e.isIntersecting) continue
      const el = e.target as HTMLElement
      io.unobserve(el)
      el.style.setProperty('--reveal-delay', `${Math.min(i++, 5) * 70}ms`) // small stagger inside one batch
      el.classList.add('is-in')
      // Once arrived, give the element back its own transitions (hover effects…).
      const done = () => { el.classList.remove('reveal', 'reveal-img', 'is-in'); el.style.removeProperty('--reveal-delay') }
      el.addEventListener('transitionend', done, { once: true })
      setTimeout(done, 1200)
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: .08 })

  const started = performance.now()
  const scan = (root: ParentNode) => {
    const first = performance.now() - started < 1500 // page still loading
    const imgs = [...root.querySelectorAll<HTMLElement>(IMG_SELECTOR)].filter(el => !seen.has(el))
    const blocks = [...root.querySelectorAll<HTMLElement>(SELECTOR)].filter(el => !seen.has(el))
    // While the page loads: what is already on screen stays put (no flash of the pre-rendered page).
    // All positions are read in one go, before any class changes: reading a position after a class
    // change forces the browser to recompute the whole page layout, once per element.
    const onScreen = new Set<HTMLElement>()
    if (first) for (const el of [...imgs, ...blocks]) if (el.getBoundingClientRect().top < window.innerHeight) onScreen.add(el)
    let n = 0, m = 0
    for (const el of imgs) {
      seen.add(el)
      if (el.style.transform || el.style.opacity || ++m > MAX_PER_BATCH) continue
      if (onScreen.has(el)) continue
      el.classList.add('reveal-img')
      io.observe(el)
    }
    for (const el of blocks) {
      seen.add(el)
      // Already animated by another library (inline transform/opacity), nested in an animated card, or too many: leave as is.
      if (el.style.transform || el.style.opacity || el.parentElement?.closest('.reveal') || ++n > MAX_PER_BATCH) continue
      if (onScreen.has(el)) continue
      el.classList.add('reveal')
      io.observe(el)
    }
  }
  const start = () => {
    scan(document)
    let queued = false
    new MutationObserver(() => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => { queued = false; scan(document) })
    }).observe(document.body, { childList: true, subtree: true })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start()
}
