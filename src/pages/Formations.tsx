import { useMemo, useState } from 'react'
import { ArrowRight, GraduationCap, Search } from 'lucide-react'
import { GlassCard, Section } from '../components/ui'
import { isPromoActive, useFormations } from '../lib/formations'
import type { Formation } from '../lib/formations'
import { PriceDisplay } from '../components/price'
import { FinalCta } from '../components/final-cta'

const steps = ['Choisissez votre formation', 'Payez avec votre solde, MonCash, NatCash, USDT ou PayPal', 'Accédez à vos cours depuis votre compte', 'Apprenez à votre rythme']

// Search ignores accents and case.
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
type Filter = 'all' | 'promo' | `level:${string}`

export function Formations() {
  const { items, loading, error } = useFormations()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  // Filters are built from the real data: a "promo" chip only if a promotion is running,
  // and one chip per level the admin has filled in.
  const filters = useMemo(() => {
    const list: { id: Filter; label: string }[] = [{ id: 'all', label: 'Toutes' }]
    if (items.some(f => isPromoActive(f))) list.push({ id: 'promo', label: 'En promotion' })
    for (const level of [...new Set(items.map(f => f.level.trim()).filter(Boolean))]) list.push({ id: `level:${level}`, label: level })
    return list
  }, [items])

  const visible = useMemo(() => {
    const q = fold(search.trim())
    return items.filter((f: Formation) =>
      (filter === 'all' || (filter === 'promo' ? isPromoActive(f) : f.level.trim() === filter.slice(6)))
      && (!q || fold(`${f.title} ${f.short} ${f.description} ${f.learn.join(' ')}`).includes(q)))
  }, [items, search, filter])

  return <>
    <Section id="formations" heading="h1" label="FORMATIONS" title="Apprenez avec Genius Agency" description="Des formations pratiques pour développer vos compétences numériques. Payez avec le moyen qui vous convient.">
      <ol className="mini-steps">{steps.map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}</ol>
    </Section>
    <section className="shell section" aria-label="Liste des formations">
      <h2 className="sr-only">Liste des formations</h2>
      {!loading && !error && items.length > 1 && <div className="formation-tools">
        <label className="formation-search"><span className="sr-only">Rechercher une formation</span><Search size={18} aria-hidden="true" />
          <input type="search" value={search} placeholder="Rechercher une formation" onChange={e => setSearch(e.currentTarget.value)} /></label>
        {filters.length > 1 && <div className="chip-row" role="group" aria-label="Filtrer les formations">{filters.map(f => <button key={f.id} type="button" className={`chip ${filter === f.id ? 'is-active' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}</div>}
      </div>}
      {!loading && !error && items.length > 1 && <p className="formation-count" role="status">{visible.length} formation{visible.length > 1 ? 's' : ''}</p>}
      {loading ? <div className="service-grid">{[0, 1, 2].map(i => <div key={i} className="formation-skeleton" />)}</div>
        : error || items.length === 0 ? <GlassCard><p>{error ? 'Impossible de charger les formations. Vérifiez votre connexion.' : 'Aucune formation disponible pour le moment.'}</p></GlassCard>
        : visible.length === 0 ? <GlassCard><p>Aucune formation ne correspond à votre recherche.</p><button type="button" className="button button-ghost" onClick={() => { setSearch(''); setFilter('all') }}>Effacer les filtres</button></GlassCard>
        : <div className="service-grid">{visible.map(formation => <GlassCard className="service-card formation-card" key={formation.id}>
            {formation.thumb
              ? <img className="formation-thumb" src={formation.thumb} alt="" loading="lazy" decoding="async" />
              : <span className="tile-icon"><GraduationCap aria-hidden="true" /></span>}
            <h3>{formation.title}</h3><p>{formation.short}</p>
            <PriceDisplay formation={formation} />
            <a className="button button-primary" href={`/formation/${formation.id}`}>Voir la formation <ArrowRight size={18} aria-hidden="true" /></a>
          </GlassCard>)}</div>}
    </section>
    <FinalCta id="formations-cta" title="Une question sur une formation ?" text="Notre équipe vous aide à choisir la formation adaptée à votre objectif." message="Bonjour Genius Agency, j’ai une question sur vos formations." />
  </>
}
