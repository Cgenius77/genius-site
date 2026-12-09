import { useMemo, useState } from 'react'
import { ArrowRight, BarChart3, Clock, GraduationCap, ListVideo, MonitorPlay, Search, Users } from 'lucide-react'
import { GlassCard, Section } from '../components/ui'
import { discountPercent, effectivePrice, isPromoActive, useFormations } from '../lib/formations'
import type { Formation } from '../lib/formations'
import { PriceDisplay } from '../components/price'
import { FinalCta } from '../components/final-cta'

const steps = ['Choisissez votre formation', 'Payez avec votre solde, MonCash, NatCash, USDT ou PayPal', 'Accédez à vos cours depuis votre compte', 'Apprenez à votre rythme']

// Search ignores accents and case.
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
type PriceFilter = 'all' | 'priced' | 'tbc' | 'promo'
type Sort = 'reco' | 'popular' | 'asc' | 'desc'
const sorts: { id: Sort; label: string }[] = [{ id: 'reco', label: 'Recommandées' }, { id: 'popular', label: 'Plus d’étudiants' }, { id: 'asc', label: 'Prix croissant' }, { id: 'desc', label: 'Prix décroissant' }]
// Price sort never mixes currencies: HTG first, then USD (older formations), "prix à confirmer" last.
const priceRank = (f: Formation) => effectivePrice(f) === null ? 2 : f.currency === 'HTG' ? 0 : 1

export function Formations() {
  const { items, loading, error } = useFormations()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [level, setLevel] = useState('all')
  const [price, setPrice] = useState<PriceFilter>('all')
  const [sort, setSort] = useState<Sort>('reco')

  // Choices are built from the real data only (a category or level appears once the admin fills it in).
  const categories = useMemo(() => [...new Set(items.map(f => f.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [items])
  const levels = useMemo(() => [...new Set(items.map(f => f.level.trim()).filter(Boolean))], [items])
  const hasPromo = items.some(f => isPromoActive(f))
  const hasStudents = items.some(f => f.studentsCount !== null)

  const visible = useMemo(() => {
    const q = fold(search.trim())
    const list = items.filter((f: Formation) =>
      (category === 'all' || f.category === category)
      && (level === 'all' || f.level.trim() === level)
      && (price === 'all' || (price === 'promo' ? isPromoActive(f) : price === 'tbc' ? f.price === null : f.price !== null))
      && (!q || fold(`${f.title} ${f.short} ${f.description} ${f.category} ${f.learn.join(' ')}`).includes(q)))
    if (sort === 'popular') return [...list].sort((a, b) => (b.studentsCount ?? -1) - (a.studentsCount ?? -1))
    if (sort === 'asc' || sort === 'desc') return [...list].sort((a, b) => priceRank(a) - priceRank(b) || (sort === 'asc' ? 1 : -1) * ((effectivePrice(a) ?? 0) - (effectivePrice(b) ?? 0)))
    return list
  }, [items, search, category, level, price, sort])
  const reset = () => { setSearch(''); setCategory('all'); setLevel('all'); setPrice('all') }

  return <>
    <Section id="formations" heading="h1" label="GENIUS AGENCY ACADEMY" title="Apprenez avec Genius Agency" description="Des formations pratiques pour développer vos compétences numériques. Payez avec le moyen qui vous convient.">
      <ol className="mini-steps">{steps.map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}</ol>
    </Section>
    <section className="shell section" aria-label="Liste des formations">
      <h2 className="sr-only">Liste des formations</h2>
      {!loading && !error && items.length > 1 && <div className="formation-tools">
        <label className="formation-search"><span className="sr-only">Rechercher une formation</span><Search size={18} aria-hidden="true" />
          <input type="search" value={search} placeholder="Rechercher une formation" onChange={e => setSearch(e.currentTarget.value)} /></label>
        {levels.length > 1 && <label className="formation-select"><span>Niveau</span>
          <select value={level} onChange={e => setLevel(e.currentTarget.value)}><option value="all">Tous</option>{levels.map(l => <option key={l} value={l}>{l}</option>)}</select></label>}
        <label className="formation-select"><span>Prix</span>
          <select value={price} onChange={e => setPrice(e.currentTarget.value as PriceFilter)}><option value="all">Tous</option><option value="priced">Prix fixé</option><option value="tbc">Prix à confirmer</option>{hasPromo && <option value="promo">En promotion</option>}</select></label>
        <label className="formation-select"><span>Trier</span>
          <select value={sort} onChange={e => setSort(e.currentTarget.value as Sort)}>{sorts.filter(s => s.id !== 'popular' || hasStudents).map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      </div>}
      {!loading && !error && categories.length > 0 && <div className="chip-row formation-cats" role="group" aria-label="Catégories">
        {['all', ...categories].map(c => <button key={c} type="button" className={`chip ${category === c ? 'is-active' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)}>{c === 'all' ? 'Toutes' : c}</button>)}
      </div>}
      {!loading && !error && items.length > 1 && <p className="formation-count" role="status">{visible.length} formation{visible.length > 1 ? 's' : ''}</p>}
      {loading ? <div className="formation-grid" aria-label="Chargement des formations">{[0, 1, 2].map(i => <div key={i} className="formation-skeleton" />)}</div>
        : error || items.length === 0 ? <GlassCard><p>{error ? 'Impossible de charger les formations. Vérifiez votre connexion.' : 'Aucune formation disponible pour le moment.'}</p></GlassCard>
        : visible.length === 0 ? <div className="formation-empty"><GraduationCap size={36} aria-hidden="true" /><h3>Aucune formation ne correspond à votre recherche</h3><p>Essayez un autre mot ou une autre catégorie.</p><button type="button" className="button button-ghost" onClick={reset}>Effacer les filtres</button></div>
        : <div className="formation-grid">{visible.map(formation => <FormationCard key={formation.id} formation={formation} />)}</div>}
    </section>
    <FinalCta id="formations-cta" title="Une question sur une formation ?" text="Notre équipe vous aide à choisir la formation adaptée à votre objectif." message="Bonjour Genius Agency, j’ai une question sur vos formations." />
  </>
}

// Card: fixed 16:9 visual (the flyer is shown whole over a blurred copy, never cut),
// or a branded placeholder when there is no image, so every card has the same structure.
function FormationCard({ formation }: { formation: Formation }) {
  const promo = isPromoActive(formation)
  const meta = [
    formation.duration && { icon: Clock, value: formation.duration },
    formation.level && { icon: BarChart3, value: formation.level },
    formation.format && { icon: MonitorPlay, value: formation.format },
    formation.lessonCount > 0 && { icon: ListVideo, value: formation.moduleCount > 0 ? `${formation.moduleCount} module${formation.moduleCount > 1 ? 's' : ''} · ${formation.lessonCount} leçon${formation.lessonCount > 1 ? 's' : ''}` : `${formation.lessonCount} leçon${formation.lessonCount > 1 ? 's' : ''}` },
  ].filter(Boolean) as { icon: typeof Clock; value: string }[]
  const link = `/formation/${formation.id}`
  return <article className="fcard">
    <a className="fcard-visual" href={link} tabIndex={-1} aria-hidden="true">
      {formation.thumb
        ? <><img className="fcard-blur" src={formation.thumb} alt="" loading="lazy" decoding="async" /><img className="fcard-img" src={formation.thumb} alt="" loading="lazy" decoding="async" /></>
        : <span className="fcard-placeholder"><GraduationCap size={34} aria-hidden="true" /><span>{formation.title}</span></span>}
      {formation.category && <span className="fcard-cat">{formation.category}</span>}
      {promo && <span className="fcard-badge">−{discountPercent(formation)} %</span>}
    </a>
    <div className="fcard-body">
      <h3><a href={link}>{formation.title}</a></h3>
      {formation.short && <p>{formation.short}</p>}
      {meta.length > 0 && <ul className="fcard-meta">{meta.map(m => <li key={m.value}><m.icon size={14} aria-hidden="true" />{m.value}</li>)}</ul>}
      {formation.studentsCount !== null && formation.studentsCount > 0 && <p className="fcard-students"><Users size={15} aria-hidden="true" />{formation.studentsCount.toLocaleString('fr-FR')} étudiant{formation.studentsCount > 1 ? 's' : ''}</p>}
      <div className="fcard-foot">
        <PriceDisplay formation={formation} />
        <a className="button button-primary" href={link}>Voir la formation <ArrowRight size={18} aria-hidden="true" /></a>
      </div>
    </div>
  </article>
}
