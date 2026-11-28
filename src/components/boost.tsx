import { useState } from 'react'
import { ArrowUpRight, Clock, Eye } from 'lucide-react'
import { boostPlatforms, formatHTG } from '../data/boost'
import type { BoostPlatform } from '../data/boost'
import { GlassCard, whatsapp } from './ui'

export function BoostPlans() {
  const [active, setActive] = useState<BoostPlatform['id']>('facebook')
  const platform = boostPlatforms.find(p => p.id === active) ?? boostPlatforms[0]
  return <div className="boost">
    <div className="boost-head">
      <h3>Plans de boostage</h3>
      <div className="boost-tabs" role="tablist" aria-label="Plateforme">
        {boostPlatforms.map(p => <button key={p.id} type="button" role="tab" id={`tab-${p.id}`} aria-controls="boost-panel" aria-selected={p.id === active} className="boost-tab" onClick={() => setActive(p.id)}>
          <span className={`boost-dot is-${p.id}`} aria-hidden="true" />{p.id === 'facebook' ? 'Facebook' : 'TikTok'}
        </button>)}
      </div>
    </div>

    <div id="boost-panel" role="tabpanel" aria-labelledby={`tab-${platform.id}`}>
      {platform.plans.length === 0
        ? <GlassCard className="boost-empty"><p><strong>{platform.name}</strong> : tarifs communiqués sur demande.</p>
            <a className="button button-primary" href={whatsapp(`Bonjour Genius Agency, je souhaite connaître les tarifs du ${platform.name}.`)}>Demander les tarifs <ArrowUpRight size={16} aria-hidden="true" /></a></GlassCard>
        : <div className="boost-plans">{platform.plans.map(plan => <GlassCard key={plan.id} className="boost-plan">
            <div className="boost-plan-head"><h4>{plan.title}</h4><span className="boost-duration"><Clock size={14} aria-hidden="true" />{plan.duration}</span></div>
            <ul className="boost-options">{plan.options.map(option => <li key={option.views}>
              <a href={whatsapp(`Bonjour Genius Agency, je souhaite commander un ${platform.name} – ${plan.title} (${plan.duration}) : ${option.views} vues pour ${formatHTG(option.price)}.`)} aria-label={`Commander ${option.views} vues pour ${formatHTG(option.price)}`}>
                <span className="boost-views"><Eye size={15} aria-hidden="true" />{option.views} <small>vues</small></span>
                <span className="boost-price">{formatHTG(option.price)}</span>
                <ArrowUpRight size={15} className="boost-go" aria-hidden="true" />
              </a>
            </li>)}</ul>
          </GlassCard>)}</div>}
      <p className="boost-note">Touchez un forfait pour le commander sur WhatsApp. Les vues sont des estimations et varient selon le contenu et l’audience.</p>
    </div>
  </div>
}
