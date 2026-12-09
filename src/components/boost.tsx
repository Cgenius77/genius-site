import { useState } from 'react'
import { ArrowUpRight, CalendarDays, Clock, Eye, Megaphone, Minus, Plus } from 'lucide-react'
import { formatHTG, MAX_BOOST_DAYS } from '../data/boost'
import { useBoostPlatforms } from '../lib/boost'
import type { BoostOption, BoostPlan, BoostPlatform } from '../data/boost'
import { GlassCard, whatsapp } from './ui'
import { boostImageIds, useServiceThumbs } from '../lib/service-images'
import { ServiceVisual } from './service-visual'

export function BoostPlans() {
  const boostPlatforms = useBoostPlatforms()
  const [active, setActive] = useState<BoostPlatform['id']>('facebook')
  const platform = boostPlatforms.find(p => p.id === active) ?? boostPlatforms[0]
  const thumbs = useServiceThumbs()
  const imageId = boostImageIds[platform.id]
  return <div className="boost">
    <div className="boost-head">
      <h3>Plans de boostage</h3>
      <div className="boost-tabs" role="tablist" aria-label="Plateforme">
        {boostPlatforms.map(p => <button key={p.id} type="button" role="tab" id={`tab-${p.id}`} aria-controls="boost-panel" aria-selected={p.id === active} className="boost-tab" onClick={() => setActive(p.id)}>
          {thumbs[boostImageIds[p.id]] ? <img className="boost-tab-img" src={thumbs[boostImageIds[p.id]]} alt="" width={22} height={22} /> : <span className={`boost-dot is-${p.id}`} aria-hidden="true" />}{p.id === 'facebook' ? 'Facebook' : 'TikTok'}
        </button>)}
      </div>
    </div>

    <div id="boost-panel" role="tabpanel" aria-labelledby={`tab-${platform.id}`}>
      {thumbs[imageId] && <div className="boost-visual"><ServiceVisual service={{ id: imageId, name: platform.name, description: '', icon: Megaphone }} thumb={thumbs[imageId]} /><strong>{platform.name}</strong></div>}
      {platform.mode === 'plans'
        ? <FixedPlans name={platform.name} plans={platform.plans} />
        : <DailyPlan name={platform.name} options={platform.daily} />}
    </div>
  </div>
}

function OnRequest({ name }: { name: string }) {
  return <GlassCard className="boost-empty"><p><strong>{name}</strong> : tarifs communiqués sur demande.</p>
    <a className="button button-primary" href={whatsapp(`Bonjour Genius Agency, je souhaite connaître les tarifs du ${name}.`)}>Demander les tarifs <ArrowUpRight size={16} aria-hidden="true" /></a></GlassCard>
}

function OptionRow({ option, total, message }: { option: BoostOption; total: number; message: string }) {
  return <li>
    <a href={whatsapp(message)}>
      <span className="boost-views"><Eye size={15} aria-hidden="true" />{option.views} <small>vues</small></span>
      <span className="boost-price">{formatHTG(total)}</span>
      <span className="sr-only"> : commander sur WhatsApp</span>
      <ArrowUpRight size={15} className="boost-go" aria-hidden="true" />
    </a>
  </li>
}

function FixedPlans({ name, plans }: { name: string; plans: BoostPlan[] }) {
  if (plans.length === 0) return <OnRequest name={name} />
  return <>
    <div className="boost-plans">{plans.map(plan => <GlassCard key={plan.id} className="boost-plan">
      <div className="boost-plan-head"><h4>{plan.title}</h4><span className="boost-duration"><Clock size={14} aria-hidden="true" />{plan.duration}</span></div>
      <ul className="boost-options">{plan.options.map(option => <OptionRow key={option.views} option={option} total={option.price}
        message={`Bonjour Genius Agency, je souhaite commander un ${name} – ${plan.title} (${plan.duration}) : ${option.views} vues pour ${formatHTG(option.price)}.`} />)}</ul>
    </GlassCard>)}</div>
    <p className="boost-note">Touchez un forfait pour le commander sur WhatsApp. Les vues sont des estimations et varient selon le contenu et l’audience.</p>
  </>
}

// One daily plan: the customer chooses the number of days and every price is multiplied.
export function DailyPlan({ name, options }: { name: string; options: BoostOption[] }) {
  const [days, setDays] = useState(1)
  if (options.length === 0) return <OnRequest name={name} />
  const setClamped = (value: number) => setDays(Math.min(MAX_BOOST_DAYS, Math.max(1, Math.round(value) || 1)))
  const label = `${days} jour${days > 1 ? 's' : ''}`
  return <>
    <GlassCard className="boost-plan boost-daily">
      <div className="boost-plan-head"><h4>Plan journalier</h4><span className="boost-duration"><Clock size={14} aria-hidden="true" />24 heures</span></div>
      <div className="days-picker">
        <label htmlFor="boost-days"><CalendarDays size={16} aria-hidden="true" /> Nombre de jours</label>
        <div className="days-control">
          <button type="button" onClick={() => setClamped(days - 1)} disabled={days <= 1} aria-label="Un jour de moins"><Minus size={16} /></button>
          <input id="boost-days" type="number" inputMode="numeric" min={1} max={MAX_BOOST_DAYS} value={days} onChange={e => setClamped(Number(e.currentTarget.value))} />
          <button type="button" onClick={() => setClamped(days + 1)} disabled={days >= MAX_BOOST_DAYS} aria-label="Un jour de plus"><Plus size={16} /></button>
        </div>
      </div>
      <ul className="boost-options">{options.map(option => <OptionRow key={option.views} option={option} total={option.price * days}
        message={`Bonjour Genius Agency, je souhaite commander un ${name} – Plan journalier : ${option.views} vues par jour, pendant ${label}, soit ${formatHTG(option.price * days)} (${formatHTG(option.price)} × ${days}).`} />)}</ul>
      {days > 1 && <p className="boost-note">Prix pour {label} ({days} × le prix journalier). Les vues indiquées sont par jour.</p>}
    </GlassCard>
    <p className="boost-note">Choisissez le nombre de jours, puis touchez un forfait pour le commander sur WhatsApp. Les vues sont des estimations et varient selon le contenu et l’audience.</p>
  </>
}
