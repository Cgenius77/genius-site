import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { loadFullImage } from '../lib/gallery'
import type { GalleryItem } from '../lib/gallery'

// Full-screen image viewer: arrows / swipe to navigate, Escape or backdrop click to close.
export function Lightbox({ items, index, onIndex, onClose, load = loadFullImage }: { items: (Pick<GalleryItem, 'id' | 'thumb' | 'caption'> & Partial<GalleryItem>)[]; index: number; onIndex: (i: number) => void; onClose: () => void; load?: (id: string) => Promise<string | null> }) {
  const item = items[index]
  const [full, setFull] = useState<Record<string, string>>({})
  const closeRef = useRef<HTMLButtonElement>(null)
  const touchX = useRef<number | null>(null)
  const count = items.length
  const go = (step: number) => onIndex((index + step + count) % count)

  // Load the large version of the current image (and the next one, for instant navigation).
  useEffect(() => {
    for (const target of [item, items[(index + 1) % count]]) {
      if (!target || full[target.id]) continue
      // If the large version is missing or fails, fall back to the (sharp) thumbnail instead of staying blurred.
      void load(target.id).then(src => setFull(f => ({ ...f, [target.id]: src ?? target.thumb })))
    }
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' && count > 1) go(1)
      else if (e.key === 'ArrowLeft' && count > 1) go(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; previous?.focus() }
  }) // re-bound each render so `go` sees the current index

  if (!item) return null
  return createPortal(<div className="lightbox" role="dialog" aria-modal="true" aria-label={`Image ${index + 1} sur ${count}`}
    onClick={e => { if (e.target === e.currentTarget) onClose() }}
    onTouchStart={e => { touchX.current = e.touches[0].clientX }}
    onTouchEnd={e => {
      if (touchX.current === null || count < 2) return
      const dx = e.changedTouches[0].clientX - touchX.current
      touchX.current = null
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
    }}>
    <button ref={closeRef} type="button" className="lightbox-close" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
    {count > 1 && <button type="button" className="lightbox-nav is-prev" onClick={() => go(-1)} aria-label="Image précédente"><ChevronLeft size={26} /></button>}
    <figure className="lightbox-figure">
      <img src={full[item.id] ?? item.thumb} alt={item.caption || 'Réalisation Genius Agency'} className={full[item.id] ? '' : 'is-loading'} />
      <figcaption>{item.caption && <span>{item.caption}</span>}<small>{index + 1} / {count}</small></figcaption>
    </figure>
    {count > 1 && <button type="button" className="lightbox-nav is-next" onClick={() => go(1)} aria-label="Image suivante"><ChevronRight size={26} /></button>}
  </div>, document.body)
}
