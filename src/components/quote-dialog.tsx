import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { QuoteForm } from './quote-form'

// Quote form in a modal window (header button). Native <dialog>: focus stays inside, Escape closes it.
export function QuoteDialog({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = box.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={box} className="quote-dialog" aria-labelledby="devis-form-titre"
    onCancel={e => { e.preventDefault(); onClose() }} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <QuoteForm />
    <button type="button" className="quote-close" aria-label="Fermer" onClick={onClose}><X size={20} aria-hidden="true" /></button>
  </dialog>
}
