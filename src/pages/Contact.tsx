import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Megaphone, MessageCircle, Users } from 'lucide-react'
import { useCommunityLinks } from '../lib/community'
import type { CommunityLink } from '../lib/community'
import { routeParam } from '../router'
import { useFormations } from '../lib/formations'
import { useServiceCategories } from '../lib/services'
import { boostPlatforms } from '../data/boost'
import { GlassCard, phones, Section, whatsapp } from '../components/ui'
import { socialLinks } from '../components/layout'
import { FAQ } from '../components/content'

export function Contact() {
  const formations = useFormations().items
  const categories = useServiceCategories()
  const community = useCommunityLinks()
  const [tab, setTab] = useState<'contact' | 'communaute'>(routeParam() === 'communaute' ? 'communaute' : 'contact')
  const showCommunity = Boolean(community?.length)
  const current = showCommunity ? tab : 'contact'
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
    {showCommunity && <div className="contact-tabs" role="tablist" aria-label="Contact ou communauté">
      <button type="button" role="tab" id="tab-contact" aria-controls="panel-contact" aria-selected={current === 'contact'} className="contact-tab" onClick={() => setTab('contact')}><MessageCircle size={16} aria-hidden="true" /> Contact</button>
      <button type="button" role="tab" id="tab-communaute" aria-controls="panel-communaute" aria-selected={current === 'communaute'} className="contact-tab" onClick={() => setTab('communaute')}><Users size={16} aria-hidden="true" /> Communauté</button>
    </div>}
    {current === 'communaute' && community ? <div id="panel-communaute" role="tabpanel" aria-labelledby="tab-communaute"><Community links={community} /></div> :
    <div className="contact-grid" id="panel-contact" role={showCommunity ? 'tabpanel' : undefined} aria-labelledby={showCommunity ? 'tab-contact' : undefined}><GlassCard className="contact-info">
        <h2>Joindre notre équipe</h2><p>Échanges en français et en créole, directement sur WhatsApp.</p>
        <div className="phone-list">{phones.map(([number, label]) => <a className="button button-glass" key={number} href={whatsapp(undefined, number)}><MessageCircle size={18} aria-hidden="true" />{label}</a>)}</div>
        <p>Suivez-nous</p>
        <div className="contact-socials">{socialLinks.map(({ label, href: link, icon: Icon }) => <a className="icon-button" key={label} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Genius Agency sur ${label}`} title={label}><Icon size={18} /></a>)}</div>
      </GlassCard>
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
      </form></GlassCard></div>}
  </Section>
}

// WhatsApp group and channels (links entered in the admin: Contenu du site → Communauté WhatsApp).
function Community({ links }: { links: CommunityLink[] }) {
  return <div className="community">
    <p className="community-intro">Rejoignez la communauté Genius Agency sur WhatsApp : nouveautés, offres et entraide entre membres.</p>
    <div className="community-grid">{links.map(link => { const Icon = link.kind === 'group' ? Users : Megaphone; return <GlassCard key={link.url} className="community-card">
      <span className="community-icon"><Icon size={22} aria-hidden="true" /></span>
      <span className="community-kind">{link.kind === 'group' ? 'Groupe WhatsApp' : 'Chaîne WhatsApp'}</span>
      <h2>{link.title}</h2>
      {link.description && <p>{link.description}</p>}
      <a className="button button-primary" href={link.url} target="_blank" rel="noopener noreferrer">{link.kind === 'group' ? 'Rejoindre le groupe' : 'Suivre la chaîne'} <ArrowUpRight size={16} aria-hidden="true" /></a>
    </GlassCard> })}</div>
  </div>
}

export function ContactPage() {
  return <><Contact /><FAQ /></>
}
