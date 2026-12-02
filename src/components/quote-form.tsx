import { useState } from 'react'
import type { FormEvent } from 'react'
import { MessageCircle } from 'lucide-react'
import { whatsapp } from './ui'

const projects = ['Création de site internet', 'Marketing digital et campagnes', 'Identité visuelle et design']
const others = ['Boostage Facebook ou TikTok', 'Recharges et paiements', 'Formation', 'Autre demande']
const budgets = ['Moins de 5 000 HTG', '5 000 à 25 000 HTG', '25 000 à 100 000 HTG', 'Plus de 100 000 HTG']

type Name = 'name' | 'email' | 'phone' | 'service' | 'message'
const rules: [Name, (v: string) => boolean, string][] = [
  ['name', v => v.length >= 2, 'Indiquez votre nom complet.'],
  ['email', v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), 'Saisissez une adresse e-mail valide.'],
  ['phone', v => v.replace(/\D/g, '').length >= 8, 'Saisissez un numéro WhatsApp valide.'],
  ['service', v => Boolean(v), 'Choisissez le service souhaité.'],
  ['message', v => v.length >= 10, 'Décrivez votre projet en quelques mots (10 caractères minimum).'],
]

// Quote request for custom projects. Like the contact form, it opens WhatsApp with the complete
// request ready to send: nothing is stored in the database. Fixed-price services and formations
// keep their own direct ordering.
export function QuoteForm({ heading: Heading = 'h2' }: { heading?: 'h2' | 'h3' }) {
  const [error, setError] = useState<{ name: Name; text: string } | null>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const read = (key: string) => String(data.get(key) ?? '').trim()
    const bad = rules.find(([name, ok]) => !ok(read(name)))
    if (bad) {
      setError({ name: bad[0], text: bad[2] });
      (form.elements.namedItem(bad[0]) as HTMLElement | null)?.focus()
      return
    }
    setError(null)
    window.location.assign(whatsapp([
      'Bonjour Genius Agency, je souhaite obtenir un devis.',
      `Nom : ${read('name')}`,
      read('company') && `Entreprise : ${read('company')}`,
      `E-mail : ${read('email')}`,
      `WhatsApp : ${read('phone')}`,
      `Service : ${read('service')}`,
      read('budget') && `Budget estimé : ${read('budget')}`,
      `Projet : ${read('message')}`,
    ].filter(Boolean).join('\n')))
  }
  const invalid = (name: Name) => error?.name === name ? { 'aria-invalid': true, 'aria-describedby': 'devis-erreur' } as const : {}

  return <form id="devis-form" className="quote-form on-light" onSubmit={submit} onInput={() => setError(null)} noValidate aria-labelledby="devis-form-titre">
    <div><Heading id="devis-form-titre">Obtenez votre devis</Heading><p className="form-note">Les champs marqués * sont obligatoires.</p></div>
    <div className="form-row">
      <label>Nom complet *<input name="name" autoComplete="name" maxLength={100} required {...invalid('name')} /></label>
      <label>Entreprise <span className="optional">(facultatif)</span><input name="company" autoComplete="organization" maxLength={100} /></label>
    </div>
    <div className="form-row">
      <label>Adresse e-mail *<input name="email" type="email" autoComplete="email" maxLength={120} required {...invalid('email')} /></label>
      <label>Numéro WhatsApp *<input name="phone" type="tel" autoComplete="tel" placeholder="+509" maxLength={32} required {...invalid('phone')} /></label>
    </div>
    <div className="form-row">
      <label>Service souhaité *<select name="service" defaultValue="" required {...invalid('service')}>
        <option value="">Sélectionnez</option>
        <optgroup label="Projets sur mesure">{projects.map(p => <option key={p}>{p}</option>)}</optgroup>
        <optgroup label="Autres services">{others.map(p => <option key={p}>{p}</option>)}</optgroup>
      </select></label>
      <label>Budget <span className="optional">(facultatif)</span><select name="budget" defaultValue="">
        <option value="">À définir</option>{budgets.map(b => <option key={b}>{b}</option>)}
      </select></label>
    </div>
    <label>Description du projet *<textarea name="message" rows={3} maxLength={1000} required placeholder="Vos objectifs, vos délais, vos exemples…" {...invalid('message')} /></label>
    {error && <p id="devis-erreur" className="form-error" role="alert">{error.text}</p>}
    <button type="submit" className="button button-primary button-block"><MessageCircle size={18} aria-hidden="true" /> Obtenir mon devis</button>
    <p className="form-note">Votre demande s’ouvre dans WhatsApp, prête à envoyer.</p>
  </form>
}
