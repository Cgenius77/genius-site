import { useEffect, useMemo, useState } from 'react'
import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { Check, Search } from 'lucide-react'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import type { Profile } from '../lib/auth'
import { formatMoney } from '../lib/account'
import type { Wallet } from '../lib/account'
import { GlassCard } from '../components/ui'

type Client = Profile & { id: string }

// Admin: list of customer accounts with their HTG / USD balances (editable).
export function ClientsManager() {
  const { user } = useAuth()
  const [clients, setClients] = useState<Client[] | null>(null)
  const [wallets, setWallets] = useState<Record<string, Wallet>>({})
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!db) return
    const stopUsers = onSnapshot(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(300)),
      snap => setClients(snap.docs.map(d => ({ id: d.id, ...(d.data() as Profile) }))), () => setClients([]))
    const stopWallets = onSnapshot(collection(db, 'wallets'),
      snap => setWallets(Object.fromEntries(snap.docs.map(d => [d.id, { htg: Number(d.data().htg ?? 0), usd: Number(d.data().usd ?? 0) }]))), () => setWallets({}))
    return () => { stopUsers(); stopWallets() }
  }, [])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (clients ?? []).filter(c => !q || [c.fullName, c.email, c.phone].some(v => v?.toLowerCase().includes(q)))
  }, [clients, search])

  return <div className="gallery-admin">
    <div className="field client-search"><div className="field-control"><Search size={18} className="field-icon" aria-hidden="true" />
      <input type="search" placeholder="Rechercher par nom, e-mail ou téléphone" value={search} onChange={e => setSearch(e.currentTarget.value)} aria-label="Rechercher un client" /></div></div>
    {clients === null ? <p className="optional">Chargement…</p>
      : visible.length === 0 ? <GlassCard><p>Aucun client trouvé.</p></GlassCard>
      : <div className="clients-list">{visible.map(c => <ClientRow key={c.id} client={c} wallet={wallets[c.id] ?? { htg: 0, usd: 0 }} adminUid={user?.uid ?? ''} />)}</div>}
  </div>
}

function ClientRow({ client, wallet, adminUid }: { client: Client; wallet: Wallet; adminUid: string }) {
  const [htg, setHtg] = useState(String(wallet.htg))
  const [usd, setUsd] = useState(String(wallet.usd))
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  useEffect(() => { setHtg(String(wallet.htg)); setUsd(String(wallet.usd)) }, [wallet.htg, wallet.usd])
  const dirty = Number(htg) !== wallet.htg || Number(usd) !== wallet.usd

  const save = async () => {
    const h = Number(htg), u = Number(usd)
    if (!Number.isFinite(h) || !Number.isFinite(u) || h < 0 || u < 0) { setState('error'); return }
    if (!window.confirm(`Mettre le solde de ${client.fullName} à ${formatMoney(h, 'HTG')} et ${formatMoney(u, 'USD')} ?`)) return
    setState('saving')
    try {
      await setDoc(doc(db!, 'wallets', client.id), { htg: Math.round(h * 100) / 100, usd: Math.round(u * 100) / 100, updatedAt: serverTimestamp(), updatedBy: adminUid })
      setState('saved')
    } catch { setState('error') }
  }

  return <GlassCard className="client-row">
    <div className="client-id"><strong>{client.fullName || '—'}</strong><small>{client.email} · {client.phone || 'sans téléphone'}</small>
      <small>{client.role === 'agent' ? 'Agent' : 'Client'}{client.createdAt ? ` · inscrit le ${client.createdAt.toDate().toLocaleDateString('fr-FR')}` : ''}</small></div>
    <div className="client-wallet">
      <label>HTG<input type="number" inputMode="decimal" min={0} step="0.01" value={htg} onChange={e => { setHtg(e.currentTarget.value); setState('idle') }} /></label>
      <label>USD<input type="number" inputMode="decimal" min={0} step="0.01" value={usd} onChange={e => { setUsd(e.currentTarget.value); setState('idle') }} /></label>
      <button type="button" className="button button-primary admin-small" onClick={save} disabled={!dirty || state === 'saving'}>{state === 'saving' ? '…' : 'Enregistrer'}</button>
      {state === 'saved' && <span className="client-ok"><Check size={15} aria-hidden="true" /> Enregistré</span>}
      {state === 'error' && <span className="client-err">Erreur</span>}
    </div>
  </GlassCard>
}
