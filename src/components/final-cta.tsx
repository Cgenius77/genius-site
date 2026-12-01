import type { ReactNode } from 'react'
import { MessageCircle } from 'lucide-react'
import { whatsapp } from './ui'
import { href } from '../router'

// Closing call to action shared by the home page and the secondary pages.
export function FinalCta({ id = 'final-cta', title = 'Un projet en tête ? Parlons-en.', text = 'Décrivez votre besoin sur WhatsApp : nous vous répondons avec une proposition claire.', message, secondary }: {
  id?: string; title?: string; text?: string; message?: string; secondary?: ReactNode
}) {
  return <section className="shell section final-cta" aria-labelledby={`${id}-titre`}>
    <div className="final-cta-box">
      <div><h2 id={`${id}-titre`}>{title}</h2><p>{text}</p></div>
      <div className="final-cta-actions">
        <a className="button button-primary" href={whatsapp(message)}><MessageCircle size={18} aria-hidden="true" /> Écrire sur WhatsApp</a>
        {secondary ?? <a className="button button-glass" href={href('contact')}>Nous contacter</a>}
      </div>
    </div>
  </section>
}
