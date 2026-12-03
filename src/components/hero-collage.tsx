import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { heroColumns, useHeroImages } from '../lib/hero'

// Tilted collage behind the quote form: three columns of blocks scrolling slowly (CSS only).
// Each column is rendered four times (tall phones) so the loop has no visible jump.
// To keep phones fast, the page first shows one still copy of the blocks; the copies and the movement
// start once the page is loaded, and only run while the collage is on screen.
// No movement when the visitor prefers reduced motion; the button pauses it for everyone else.
export function HeroCollage() {
  const [paused, setPaused] = useState(false)
  const [ready, setReady] = useState(false)
  const [visible, setVisible] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el || (window as { __PRERENDER__?: boolean }).__PRERENDER__) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    const timer = setTimeout(() => { setReady(true); observer.observe(el) }, 2500)
    return () => { clearTimeout(timer); observer.disconnect() }
  }, [])
  return <>
    <div ref={box} className={`hero-collage ${ready ? 'is-ready' : ''} ${paused || !visible ? 'is-paused' : ''}`} aria-hidden="true">
      <div className="hero-columns">{heroColumns(useHeroImages()).map((column, c) => <div key={c} className="hero-column">
        {(ready ? [...column, ...column, ...column, ...column] : column).map((src, i) => <img key={i} src={src} alt="" width={480} height={480} loading="lazy" decoding="async" />)}
      </div>)}</div>
    </div>
    <button type="button" className="hero-pause" onClick={() => setPaused(p => !p)} aria-label={paused ? 'Faire défiler les images' : 'Mettre les images en pause'}>{paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}</button>
  </>
}
