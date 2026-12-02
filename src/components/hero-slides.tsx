import { useEffect, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { heroImages } from '../data/hero-images'

// Slow cross-fade of the images of the folder "image anime" behind the quote form (npm run images).
// Only the first image is downloaded with the page; the next one is fetched just before it is shown.
// Stops when the visitor prefers reduced motion, presses pause, or leaves the tab.
export function HeroSlides() {
  const [index, setIndex] = useState(0)
  const [seen, setSeen] = useState(1)
  const [playing, setPlaying] = useState(false)
  const count = heroImages.length
  useEffect(() => { setPlaying(count > 1 && !(window as { __PRERENDER__?: boolean }).__PRERENDER__ && !matchMedia('(prefers-reduced-motion: reduce)').matches) }, [count])
  useEffect(() => {
    if (!playing) return
    const prepare = setTimeout(() => setSeen(n => Math.min(count, Math.max(n, index + 2))), 2500)
    const next = setInterval(() => { if (!document.hidden) setIndex(i => (i + 1) % count) }, 5500)
    return () => { clearTimeout(prepare); clearInterval(next) }
  }, [playing, index, count])

  return <>
    <div className="hero-slides" aria-hidden="true">
      {heroImages.slice(0, seen).map((src, i) => <img key={src} src={src} alt="" className={i === index ? 'is-on' : ''} decoding="async" />)}
    </div>
    {count > 1 && <button type="button" className="hero-pause" onClick={() => setPlaying(p => !p)} aria-label={playing ? 'Mettre les images en pause' : 'Faire défiler les images'}>{playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}</button>}
  </>
}
