import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { serviceIcons, toCategoryDoc } from '../lib/services'
import { Home, ImageIcon, Images, Library, RotateCcw } from 'lucide-react'
import { HOME_SLOTS, homeDefaults } from '../lib/media'
import type { HomeDefault, HomeSlot } from '../lib/media'
import { GlassCard } from '../components/ui'
import { assignHomeSlot, clearHomeSlot, useHomeSlots, useMediaList } from './mediaAdmin'
import { MediaLibrary, MediaPicker } from './MediaLibrary'
import { HeroImagesManager } from './HeroImagesManager'

// Admin tab "Gestion des images": images of the home page and the image library.
// Service images are managed in "Services et prix" and formation covers in "Formations".
type View = 'accueil' | 'bibliotheque'
const views: { id: View; label: string; icon: typeof Home }[] = [
  { id: 'accueil', label: 'Page d’accueil', icon: Home }, { id: 'bibliotheque', label: 'Bibliothèque d’images', icon: Library },
]
type Feedback = { ok: boolean; text: string } | null
type Slot = { slot: HomeSlot; label: string; def?: HomeDefault; icon?: typeof Home }

// Built-in cards + service categories shown on the home page (« Afficher sur la page d'accueil »).
function useHomeCards(): Slot[] {
  const [extra, setExtra] = useState<Slot[]>([])
  useEffect(() => {
    if (!db) return
    return onSnapshot(collection(db, 'serviceCategories'), snap => setExtra(snap.docs.map(d => toCategoryDoc(d.id, d.data())).filter(c => c.home)
      .sort((a, b) => a.order - b.order).map(c => ({ slot: `home-${c.id}` as HomeSlot, label: `${c.title}${c.published ? '' : ' (masquée)'}`, icon: serviceIcons[c.icon] }))), () => setExtra([]))
  }, [])
  const builtIn = HOME_SLOTS.map(slot => ({ slot: slot as HomeSlot, label: homeDefaults[slot]?.label ?? slot, def: homeDefaults[slot] }))
  return [...builtIn.slice(0, 3), ...extra, ...builtIn.slice(3)]
}

export function ImagesManager({ adminUid }: { adminUid: string }) {
  const [view, setView] = useState<View>('accueil')
  const [picking, setPicking] = useState<HomeSlot | null>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [busy, setBusy] = useState(false)
  const slots = useHomeSlots()
  const cards = useHomeCards()
  const pickingLabel = cards.find(c => c.slot === picking)?.label ?? ''
  const media = useMediaList()
  const byId = new Map((media ?? []).map(m => [m.id, m]))

  const run = async (task: () => Promise<unknown>, ok: string) => {
    setBusy(true); setFeedback(null)
    try { await task(); setFeedback({ ok: true, text: ok }) }
    catch (e) { setFeedback({ ok: false, text: (e as { code?: string }).code === 'permission-denied' ? 'Accès refusé.' : 'Échec de l’enregistrement. Vérifiez votre connexion.' }) }
    finally { setBusy(false) }
  }

  return <div className="images-manager">
    <div className="tabs" role="tablist" aria-label="Catégories d’images">
      {views.map(v => <button key={v.id} role="tab" type="button" aria-selected={view === v.id} className="tab" onClick={() => { setView(v.id); setFeedback(null) }}><v.icon size={15} aria-hidden="true" /> {v.label}</button>)}
    </div>
    {feedback && <p className={feedback.ok ? 'form-success' : 'form-error'} role="status">{feedback.text}</p>}
    {busy && <div className="img-progress is-indeterminate" role="progressbar" aria-label="Publication en cours"><div className="img-progress-bar" /><span>Publication…</span></div>}

    {view === 'accueil' && <>
      <GlassCard className="admin-card">
        <h2><Images size={18} aria-hidden="true" /> Cartes « Domaines d’expertise »</h2>
        <p className="optional">Une photo en haut de chaque carte (format 16:9). Sans photo choisie, le site affiche l’image par défaut.</p>
        <ul className="slot-grid">{cards.map(({ slot, label, def, icon: Icon }) => {
          const chosen = slots[slot] ? byId.get(slots[slot]!) : undefined
          return <li key={slot} className="slot-card">
            <div className="slot-preview">{chosen || def ? <img src={chosen?.thumb ?? def!.src} alt={chosen?.alt ?? def!.alt} style={chosen ? undefined : { objectPosition: def!.position }} />
              : <span className="domain-icon">{Icon && <Icon aria-hidden="true" />}</span>}</div>
            <div className="slot-body">
              <strong>{label}</strong>
              <small className={chosen ? 'slot-state is-custom' : 'slot-state'}>{chosen ? `Image personnalisée : ${chosen.name}` : slots[slot] ? 'Image introuvable : l’image par défaut est affichée' : def ? 'Image par défaut' : 'Pas encore d’image : l’icône est affichée'}</small>
              <div className="media-actions">
                <button type="button" className="chip" disabled={busy} onClick={() => { setFeedback(null); setPicking(slot) }}><ImageIcon size={13} aria-hidden="true" /> {slots[slot] ? 'Changer' : 'Choisir une image'}</button>
                {slots[slot] && <button type="button" className="chip" disabled={busy} onClick={() => { if (window.confirm(`Remettre l’image par défaut sur « ${label} » ? L’image reste dans la bibliothèque.`)) void run(() => clearHomeSlot(slot), 'Image par défaut restaurée.') }}><RotateCcw size={13} aria-hidden="true" /> Image par défaut</button>}
              </div>
            </div>
          </li>
        })}</ul>
      </GlassCard>
      <h2 className="images-subtitle">Collage du formulaire de devis</h2>
      <HeroImagesManager />
    </>}
    {view === 'bibliotheque' && <GlassCard className="admin-card"><MediaLibrary adminUid={adminUid} /></GlassCard>}

    {picking && <MediaPicker adminUid={adminUid} title={`Image de la carte « ${pickingLabel} »`} folder="homepage" aspect="16:9" onClose={() => setPicking(null)}
      onPick={id => { const slot = picking; setPicking(null); void run(() => assignHomeSlot(slot, id, adminUid), 'Image publiée sur le site.') }} />}
  </div>
}
