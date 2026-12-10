import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BookOpen, Download, PlayCircle, QrCode, X } from 'lucide-react'
import type { PaymentMethod } from '../lib/payments'
import { usePaymentQr } from '../lib/payments'

// YouTube link (watch, youtu.be, shorts, embed, live) -> video id, or '' if not a YouTube video.
export function youtubeId(url: string) {
  const s = url.trim()
  if (!s) return ''
  try {
    const u = new URL(s)
    const host = u.hostname.replace(/^www\.|^m\./, '')
    let id = ''
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0]
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = u.searchParams.get('v') ?? ''
      const m = /^\/(shorts|embed|live)\/([^/?#]+)/.exec(u.pathname)
      if (!id && m) id = m[2]
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : ''
  } catch { return '' }
}

// Plays the tutorial inside the site (privacy-enhanced YouTube player), closes with Esc or the X.
export function VideoDialog({ id, title, vertical = false, onClose }: { id: string; title: string; vertical?: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [onClose])
  return <div className="video-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className={`video-dialog-box ${vertical ? 'is-vertical' : ''}`}>
      <div className="video-dialog-head"><strong>{title}</strong>
        <button ref={closeRef} type="button" className="icon-button" onClick={onClose} aria-label="Fermer la vidéo"><X size={18} /></button></div>
      <div className="video-frame"><iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`} title={title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
    </div>
  </div>
}

export function VideoButton({ method, compact = false }: { method: Pick<PaymentMethod, 'name' | 'videoUrl'>; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const id = youtubeId(method.videoUrl)
  if (!id) return null
  return <>
    <button type="button" className={`video-btn ${compact ? 'is-compact' : ''}`} onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true) }}>
      <PlayCircle size={compact ? 18 : 20} aria-hidden="true" /> {compact ? 'Voir la vidéo' : 'Regarder le tutoriel vidéo'}
    </button>
    {open && <VideoDialog id={id} title={`Tutoriel : ${method.name}`} vertical={/\/shorts\//.test(method.videoUrl)} onClose={() => setOpen(false)} />}
  </>
}

// {code}, {numero}, {nom} in a step are replaced by the method's agent code, number and account name.
function fill(step: string, m: PaymentMethod): ReactNode[] {
  const values: Record<string, string> = { code: m.agentCode, numero: m.account, nom: m.holder }
  return step.split(/(\{(?:code|numero|nom)\})/g).map((part, i) => {
    const key = /^\{(code|numero|nom)\}$/.exec(part)?.[1]
    return key ? <strong key={i}>{values[key] || '—'}</strong> : part
  })
}

// QR code of the method (scan it with the payment app), with the admin's explanation. On a phone the
// customer can download it and open it from the gallery in the MonCash / NatCash / Binance app.
export function MethodQr({ method }: { method: PaymentMethod }) {
  const image = usePaymentQr(method.id, method.qr)
  if (!method.qr || image === '') return null
  return <div className="method-qr">
    <p className="method-qr-title"><QrCode size={16} aria-hidden="true" /> Payer avec le QR code</p>
    <div className="method-qr-body">
      {image === undefined ? <div className="method-qr-img is-loading" aria-label="Chargement du QR code" />
        : <img className="method-qr-img" src={image} alt={`QR code de paiement ${method.name}`} width={220} height={220} />}
      <div className="method-qr-text">
        {method.qrText && <p>{method.qrText}</p>}
        {image && <a className="button button-ghost method-qr-dl" href={image} download={`qr-${method.id}.jpg`}><Download size={16} aria-hidden="true" /> Télécharger le QR</a>}
      </div>
    </div>
  </div>
}

// "How to pay" box: tutorial video + numbered steps written by the admin.
export function MethodGuide({ method }: { method: PaymentMethod }) {
  const steps = method.steps.filter(s => s.trim())
  if (!steps.length && !youtubeId(method.videoUrl)) return null
  return <div className="method-guide">
    <div className="method-guide-head"><BookOpen size={18} aria-hidden="true" /><strong>Comment faire</strong></div>
    <VideoButton method={method} />
    {steps.length > 0 && <ol className="method-guide-steps">{steps.map((s, i) => <li key={i}>{fill(s, method)}</li>)}</ol>}
  </div>
}
