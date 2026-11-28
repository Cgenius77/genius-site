import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { animate, useInView, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, ClipboardList, MessageCircle, PackageCheck, Quote, Sparkles } from 'lucide-react'
import { categories, serviceCount } from '../data/services'
import { useFormations } from '../lib/formations'
import { boostPlatforms } from '../data/boost'
import { GlassCard, phones, Section, whatsapp } from './ui'

const steps = [
  { icon: MessageCircle, title: 'Contact WhatsApp', text: 'Présentez-nous votre projet en quelques mots.' },
  { icon: ClipboardList, title: 'Analyse de vos besoins', text: 'Nous précisons les objectifs, le budget et les délais.' },
  { icon: Sparkles, title: 'Réalisation', text: 'Nous réalisons le travail convenu et vous informons de son avancement.' },
  { icon: PackageCheck, title: 'Livraison et suivi', text: 'Recevez vos livrables et faites le point avec notre équipe.' },
]

// Valeurs de démonstration : remplacer les nombres non vérifiés et retirer la mention avant publication.
const figuresFor = (formationCount: number) => [{ value: serviceCount, label: 'Services au catalogue', demo: false }, { value: formationCount, label: 'Formations disponibles', demo: false }, { value: 120, label: 'Projets réalisés', demo: true }]

function Counter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const visible = useInView(ref, { once: true })
  const reduced = useReducedMotion()
  const [count, setCount] = useState(value)
  useEffect(() => {
    if (!visible || reduced) return
    const animation = animate(0, value, { duration: .9, onUpdate: current => setCount(Math.round(current)) })
    return () => animation.stop()
  }, [visible, reduced, value])
  return <><span className="sr-only">{value}</span><span ref={ref} aria-hidden="true">{reduced ? value : count}</span></>
}

export function About() {
  const figures = figuresFor(useFormations().items.length)
  return <><Section id="processus" label="EN 4 ÉTAPES" title="Notre processus">
    <ol className="timeline">{steps.map(({icon: Icon, title, text}, index) => <li key={title}><span className="step-number">0{index + 1}</span><Icon aria-hidden="true" /><h3>{title}</h3><p>{text}</p></li>)}</ol>
  </Section><Section id="chiffres" label="EN CHIFFRES" title="Genius Agency en chiffres">
    <div className="stat-grid">{figures.map(({value, label, demo}) => <GlassCard className="stat" key={label}><strong><Counter value={value} /></strong><p>{label}</p>{demo && <small>Donnée de démonstration</small>}</GlassCard>)}</div>
  </Section></>
}

// À REMPLACER par de vrais avis clients
const reviews = [
  { title: 'Marketing', text: 'Emplacement réservé à un retour client sur une campagne.' },
  { title: 'Design', text: 'Emplacement réservé à un retour client sur une identité visuelle.' },
  { title: 'Formation', text: 'Emplacement réservé à un retour de participant après une formation.' },
]

export function Testimonials() {
  const [active, setActive] = useState(0)
  const move = (direction: number) => setActive(index => (index + direction + reviews.length) % reviews.length)
  return <Section id="temoignages" label="RETOURS CLIENTS" title="Témoignages" description="Aucun avis client n’est publié pour le moment.">
    <GlassCard className="testimonial"><Quote size={30} aria-hidden="true" /><div aria-live="polite"><span className="eyebrow">APERÇU · {reviews[active].title} · {active + 1}/{reviews.length}</span><p>{reviews[active].text}</p></div>
      <div className="carousel-controls"><button className="icon-button" type="button" onClick={() => move(-1)} aria-label="Carte précédente"><ArrowLeft size={19} /></button><button className="icon-button" type="button" onClick={() => move(1)} aria-label="Carte suivante"><ArrowRight size={19} /></button></div>
    </GlassCard>
  </Section>
}

type Answer = string | { intro: string; steps: [title: string, text: string][] }
const questions: [question: string, answer: Answer][] = [
  ['Quels sont les délais de réalisation ?', 'Le délai dépend du service, du volume et des éléments à fournir. Nous vous communiquons un calendrier avant de démarrer.'],
  ['Quels moyens de paiement acceptez-vous ?', 'MonCash, NatCash, USDT et PayPal. Les frais et modalités vous sont confirmés avant tout paiement.'],
  ['Comment se déroulent les formations ?', 'Choisissez une formation, payez avec votre solde (accès immédiat) ou par MonCash, NatCash, USDT ou PayPal (accès après vérification). Vos cours sont ensuite disponibles depuis votre compte.'],
  ['Comment devenir agent affilié ?', {
    intro: 'Devenir agent affilié Genius Agency se fait en quatre étapes :',
    steps: [
      ['Inscription', 'créez votre compte et déposez votre demande pour devenir agent.'],
      ['Vérification', 'notre équipe étudie votre profil. Une fois votre candidature validée, un code d’agent personnel vous est attribué.'],
      ['Contrat', 'vous recevez sur WhatsApp le contrat d’agent affilié, à lire attentivement puis à accepter.'],
      ['Activation', 'votre badge d’agent est activé : vous pouvez commencer à recommander nos services et nos formations, et percevoir vos commissions.'],
    ],
  }],
]

export function FAQ() {
  return <Section id="faq" label="QUESTIONS FRÉQUENTES" title="Vos questions, nos réponses">
    <div className="faq-list">{questions.map(([question, answer]) => <details name="faq" className="glass" key={question}><summary>{question}<ChevronDown aria-hidden="true" size={19} /></summary>
      {typeof answer === 'string' ? <p>{answer}</p> : <div className="faq-steps"><p>{answer.intro}</p>
        <ol>{answer.steps.map(([title, text]) => <li key={title}><strong>{title}</strong> : {text}</li>)}</ol></div>}
    </details>)}</div>
  </Section>
}

export function Contact() {
  const formations = useFormations().items
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const read = (key: string) => String(fields.get(key) ?? '').trim()
    if (!read('name') || !read('phone')) {
      const field = event.currentTarget.elements.namedItem(!read('name') ? 'name' : 'phone') as HTMLInputElement
      field.setCustomValidity('Veuillez renseigner ce champ.')
      field.reportValidity()
      return
    }
    window.location.assign(whatsapp(`Bonjour Genius Agency, je vous contacte depuis le site.\nNom : ${read('name')}\nTéléphone : ${read('phone')}\nSujet : ${read('service')}\nMessage : ${read('message') || 'Non renseigné'}`))
  }
  return <Section id="contact" heading="h1" label="CONTACT" title="Parlons de votre projet." description="Écrivez-nous via le formulaire ou contactez directement notre équipe sur WhatsApp.">
    <div className="contact-grid"><GlassCard><h3>Joindre notre équipe</h3><p>Basée en Haïti · Échanges en français et en créole</p><div className="phone-list">{phones.map(([number, label]) => <a className="button button-glass" key={number} href={whatsapp(undefined, number)}><MessageCircle size={18} aria-hidden="true" />{label}</a>)}</div></GlassCard>
      <GlassCard><form onSubmit={submit}><div className="form-row"><label>Nom complet <input name="name" autoComplete="name" maxLength={100} required onInput={event => event.currentTarget.setCustomValidity('')} /></label><label>Téléphone <input name="phone" type="tel" autoComplete="tel" maxLength={32} required onInput={event => event.currentTarget.setCustomValidity('')} /></label></div>
        <label>Sujet <select name="service" required defaultValue=""><option disabled value="">Sélectionnez un sujet</option>
          {categories.map(category => <optgroup key={category.id} label={category.title}>
            {category.services.map(({ name }) => <option key={name} value={`${category.short} — ${name}`}>{name}</option>)}
            {category.id === 'marketing' && boostPlatforms.map(p => <option key={p.id} value={`${category.short} — ${p.name}`}>{p.name}</option>)}
          </optgroup>)}
          <optgroup label="Formations">{formations.map(({ id, title }) => <option key={id} value={`Formation — ${title}`}>{title}</option>)}</optgroup>
          <optgroup label="Autre"><option value="Programme d’affiliation">Programme d’affiliation</option><option value="Autre demande">Autre demande</option></optgroup>
        </select></label>
        <label>Votre message <span className="optional">(facultatif)</span><textarea name="message" rows={4} maxLength={1000} /></label><p id="contact-aide" className="form-note">Relisez votre message dans WhatsApp avant de l’envoyer.</p><button className="button button-primary" aria-describedby="contact-aide" type="submit">Continuer sur WhatsApp <ArrowUpRight size={18} aria-hidden="true" /></button>
      </form></GlassCard></div>
  </Section>
}
