import { useEffect, useRef, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, writeBatch } from 'firebase/firestore'
import { ArrowLeft, ArrowRight, Download, ImagePlus, Trash2 } from 'lucide-react'
import { db } from '../lib/firebase'
import { builtInHero, MAX_HERO_IMAGES } from '../lib/hero'
import { GlassCard } from '../components/ui'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
type Item = { id: string; image: string; order: number }
type Feedback = { kind: 'idle' | 'busy' | 'error' | 'ok'; text?: string }

// Square block, centred on the picture, light enough for phones.
async function squareImage(source: Blob) {
  const bitmap = await createImageBitmap(source)
  const side = Math.min(bitmap.width, bitmap.height), size = Math.min(480, side)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  const webp = canvas.toDataURL('image/webp', 0.75)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.75) // Safari has no WebP encoder
}

// Admin: images of the moving collage behind the quote form (home page).
export function HeroImagesManager() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [state, setState] = useState<Feedback>({ kind: 'idle' })
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => onSnapshot(query(collection(fs(), 'heroImages'), orderBy('order')),
    snap => setItems(snap.docs.map(d => ({ id: d.id, image: String(d.data().image ?? ''), order: Number(d.data().order ?? 0) }))),
    () => { setItems([]); setState({ kind: 'error', text: 'Impossible de charger les images.' }) }), [])
  const busy = state.kind === 'busy'
  const room = MAX_HERO_IMAGES - (items?.length ?? 0)

  const run = async (action: () => Promise<string>, failure: string) => {
    setState({ kind: 'busy' })
    try { setState({ kind: 'ok', text: await action() }) } catch { setState({ kind: 'error', text: failure }) }
  }
  const add = (sources: Blob[]) => run(async () => {
    const images = await Promise.all(sources.slice(0, room).map(squareImage))
    const batch = writeBatch(fs()), start = Math.max(0, ...(items ?? []).map(i => i.order))
    images.forEach((image, i) => batch.set(doc(collection(fs(), 'heroImages')), { image, order: start + i + 1 }))
    await batch.commit()
    return `${images.length} image${images.length > 1 ? 's ajoutées' : ' ajoutée'}.${sources.length > room ? ` Maximum : ${MAX_HERO_IMAGES} images.` : ''}`
  }, 'Échec de l’ajout. Vérifiez que les fichiers sont bien des images et que vous êtes connecté.')
  const importBuiltIn = () => run(async () => {
    const images = await Promise.all(builtInHero.map(async url => { const r = await fetch(url); if (!r.ok) throw new Error(url); return squareImage(await r.blob()) }))
    const batch = writeBatch(fs())
    images.forEach((image, i) => batch.set(doc(collection(fs(), 'heroImages')), { image, order: i + 1 }))
    await batch.commit()
    return 'Images actuelles importées : vous pouvez maintenant les modifier.'
  }, 'Échec de l’import.')
  const remove = (item: Item) => {
    if (!window.confirm(items?.length === 1 ? 'Supprimer la dernière image ? Le site affichera de nouveau les images d’origine.' : 'Supprimer cette image ?')) return
    void run(async () => { await deleteDoc(doc(fs(), 'heroImages', item.id)); return 'Image supprimée.' }, 'Échec de la suppression.')
  }
  const move = (index: number, step: -1 | 1) => run(async () => {
    const list = [...(items ?? [])]
    const [moved] = list.splice(index, 1)
    list.splice(index + step, 0, moved)
    const batch = writeBatch(fs())
    list.forEach((item, i) => { if (item.order !== i + 1) batch.update(doc(fs(), 'heroImages', item.id), { order: i + 1 }) })
    await batch.commit()
    return 'Ordre enregistré.'
  }, 'Échec du déplacement.')

  return <div className="gallery-admin">
    <div className="gallery-admin-head">
      <p className="field-hint">Blocs qui défilent derrière « Obtenez votre devis ». Chaque image est recadrée en carré et allégée automatiquement. {MAX_HERO_IMAGES} images maximum.</p>
      <button type="button" className="button button-primary" disabled={busy || items === null || room <= 0} onClick={() => picker.current?.click()}><ImagePlus size={18} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Ajouter des images'}</button>
      <input ref={picker} type="file" accept="image/*" multiple hidden onChange={e => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (files.length) void add(files) }} />
    </div>
    {state.kind === 'error' && <p className="form-error" role="alert">{state.text}</p>}
    {state.kind === 'ok' && <p className="form-success" role="status">{state.text}</p>}
    {items === null ? <p className="optional">Chargement…</p> : items.length === 0
      ? <GlassCard><p>Le site affiche les {builtInHero.length} images d’origine. Importez-les pour les modifier, ou ajoutez vos propres images : elles les remplaceront.</p>
          <button type="button" className="button button-ghost" disabled={busy} onClick={importBuiltIn}><Download size={18} aria-hidden="true" /> Importer les images actuelles</button></GlassCard>
      : <ul className="hero-admin-grid">{items.map((item, i) => <li key={item.id}>
          <img src={item.image} alt={`Image ${i + 1}`} />
          <div>
            <button type="button" className="icon-button" disabled={busy || i === 0} aria-label={`Déplacer l’image ${i + 1} vers la gauche`} onClick={() => move(i, -1)}><ArrowLeft size={16} /></button>
            <button type="button" className="icon-button" disabled={busy || i === items.length - 1} aria-label={`Déplacer l’image ${i + 1} vers la droite`} onClick={() => move(i, 1)}><ArrowRight size={16} /></button>
            <button type="button" className="icon-button" disabled={busy} aria-label={`Supprimer l’image ${i + 1}`} onClick={() => remove(item)}><Trash2 size={16} /></button>
          </div>
        </li>)}</ul>}
  </div>
}
