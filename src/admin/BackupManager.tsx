import { useState } from 'react'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { Download, ShieldCheck } from 'lucide-react'
import { db } from '../lib/firebase'

// Read-only backup: downloads the Firestore data the admin can read as one JSON file.
// Nothing is written or deleted. Timestamps are kept as ISO dates.
const DATA = ['users', 'wallets', 'orders', 'enrollments', 'deposits', 'withdrawals', 'withdrawalMethods', 'paymentMethods',
  'moncashPayments', 'referralCodes', 'formations', 'services', 'serviceCategories', 'testimonials', 'stats',
  'communityLinks', 'media', 'siteImages', 'serviceImages', 'gallery', 'recharges', 'serviceIncome']
// Large images (several MB in total), only when asked.
const IMAGES = ['formationCovers', 'mediaData', 'serviceImagesFull', 'galleryFull', 'heroImages', 'depositProofs', 'withdrawalQr']
const SETTINGS = ['affiliation', 'boost', 'meru', 'withdrawals', 'moncash', 'delivery']

function plain(v: unknown): unknown {
  if (v && typeof v === 'object') {
    const t = v as { toDate?: () => Date; latitude?: number; path?: string }
    if (typeof t.toDate === 'function') return t.toDate().toISOString()
    if (Array.isArray(v)) return v.map(plain)
    if (typeof t.path === 'string' && 'firestore' in (v as object)) return t.path
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  }
  return v
}

export function BackupManager() {
  const [images, setImages] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [summary, setSummary] = useState<{ name: string; count: number | string }[] | null>(null)

  const run = async () => {
    if (!db) return
    const fs = db
    setBusy(true); setSummary(null)
    const out: Record<string, unknown> = {}
    const counts: { name: string; count: number | string }[] = []
    const grab = async (name: string) => {
      setStatus(`Lecture : ${name}…`)
      try {
        const snap = await getDocs(collection(fs, name))
        out[name] = Object.fromEntries(snap.docs.map(d => [d.id, plain(d.data())]))
        counts.push({ name, count: snap.size })
        return snap.docs.map(d => d.id)
      } catch (e) { out[name] = { _error: String((e as Error).message ?? e) }; counts.push({ name, count: 'erreur' }); return [] }
    }
    for (const name of DATA) {
      const ids = await grab(name)
      if (name === 'formations') {
        const lessons: Record<string, unknown> = {}
        let total = 0
        for (const fid of ids) {
          setStatus(`Lecture : leçons de ${fid}…`)
          try {
            const snap = await getDocs(collection(fs, 'formationContent', fid, 'lessons'))
            lessons[fid] = Object.fromEntries(snap.docs.map(d => [d.id, plain(d.data())])); total += snap.size
          } catch (e) { lessons[fid] = { _error: String((e as Error).message ?? e) } }
        }
        out.formationContent = lessons
        counts.push({ name: 'formationContent (leçons)', count: total })
      }
    }
    if (images) for (const name of IMAGES) await grab(name)
    const settings: Record<string, unknown> = {}
    for (const id of SETTINGS) {
      try { const s = await getDoc(doc(fs, 'settings', id)); settings[id] = s.exists() ? plain(s.data()) : null } catch (e) { settings[id] = { _error: String((e as Error).message ?? e) } }
    }
    out.settings = settings
    counts.push({ name: 'settings', count: SETTINGS.length })

    const now = new Date()
    const file = { exportedAt: now.toISOString(), project: 'genius-agency-dd98a', includesImages: images, data: out }
    const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `sauvegarde-genius-${now.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    setSummary(counts); setStatus(`Sauvegarde téléchargée (${(blob.size / 1024 / 1024).toFixed(2)} Mo).`); setBusy(false)
  }

  return <div className="gallery-admin backup-admin">
    <div><h2 className="backup-title">Sauvegarde des données</h2>
      <p className="optional">Télécharge une copie de la base de données sur cet appareil. Lecture seule : rien n’est modifié ni supprimé.</p></div>
    <div className="backup-box">
      <label className="backup-check"><input type="checkbox" checked={images} onChange={e => setImages(e.currentTarget.checked)} disabled={busy} /> Inclure les images (fichier beaucoup plus lourd)</label>
      <button type="button" className="button button-primary" disabled={busy} onClick={run}><Download size={18} aria-hidden="true" /> {busy ? 'Sauvegarde en cours…' : 'Exporter les données (JSON)'}</button>
      {status && <p className="field-hint" role="status">{status}</p>}
      <p className="field-hint"><ShieldCheck size={14} aria-hidden="true" /> Le fichier contient des données personnelles et les soldes des clients : gardez-le en lieu sûr, ne le partagez pas.</p>
    </div>
    {summary && <table className="backup-table"><thead><tr><th>Collection</th><th>Documents</th></tr></thead>
      <tbody>{summary.map(s => <tr key={s.name}><td>{s.name}</td><td>{s.count}</td></tr>)}</tbody></table>}
  </div>
}
