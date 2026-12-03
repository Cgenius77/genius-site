import { Clapperboard, Facebook, Megaphone, Palette } from 'lucide-react'
import { TikTokIcon } from './layout'

// Dark rectangle with three tilted cards whose tips go slightly past its edges (home page hero).
// Purely illustrative: the chart has no figures. Each card: .hc-slot = place, .hc-tilt = angle, .hc-float = slow movement.
export function HeroCards() {
  return <div className="hero-panel on-light" role="img" aria-label="Création de sites web, marketing digital et formations digitales : Canva, Facebook Ads, montage vidéo">
    <div className="hc-clip"><span className="hc-disc" /><span className="hc-ring" /></div>
    <div className="hc-slot hc-1"><div className="hc-tilt"><div className="hc-float">
      <div className="hc-dots"><i /><i /><i /><span /></div>
      <div className="hc-site">
        <div className="hc-nav"><strong>Votre marque</strong><i /><i /><i /><b>Contact</b></div>
        <div className="hc-body">
          <div><small>Création de sites web</small><strong className="hc-title">Votre activité, visible en ligne</strong><p>Un site clair, rapide et adapté au mobile.</p><b>Découvrir</b></div>
          <img src="/visuels/hero/tshirt-blanc.webp" alt="" width={480} height={480} decoding="async" />
        </div>
      </div>
    </div></div></div>
    <div className="hc-slot hc-2"><div className="hc-tilt"><div className="hc-float">
      <div><strong className="hc-title">Marketing digital</strong><p>Touchez les bonnes personnes sur les réseaux.</p>
        <div className="hc-nets"><span><Facebook size={20} /></span><span><TikTokIcon size={20} /></span></div></div>
      <svg className="hc-chart" viewBox="0 0 220 120"><path className="hc-lines" d="M0 30H220M0 60H220M0 90H220" /><path className="hc-area" d="M0 104C30 98 42 80 68 82S108 66 130 54s42-4 90-42V120H0Z" /><path className="hc-curve" pathLength={1} d="M0 104C30 98 42 80 68 82S108 66 130 54s42-4 90-42" /><circle cx="214" cy="17" r="6" /></svg>
    </div></div></div>
    <div className="hc-slot hc-3"><div className="hc-tilt"><div className="hc-float">
      <strong className="hc-title">Formations digitales</strong>
      <ul><li><span><Palette size={18} /></span>Canva</li><li><span><Megaphone size={18} /></span>Facebook Ads</li><li><span><Clapperboard size={18} /></span>Montage vidéo</li></ul>
    </div></div></div>
  </div>
}
