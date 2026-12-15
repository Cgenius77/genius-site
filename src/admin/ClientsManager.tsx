import { useEffect, useMemo, useRef, useState } from 'react'
import { Timestamp, collection, doc, getCountFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { AlertTriangle, Check, Pencil, Search, Trash2, UserPlus, Users, Wallet as WalletIcon, X } from 'lucide-react'
import { auth, db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import type { Profile } from '../lib/auth'
import { formatMoney } from '../lib/account'
import type { Wallet } from '../lib/account'
import { GlassCard } from '../components/ui'

type Client = Profile & { id: string }
const SHOWN = 300
const DAY = 86400000

// Admin: registered accounts (total and new ones), compact list with balances (editable) and deletion.
export function ClientsManager() {
  const { user } = useAuth()
  const [clients, setClients] = useState<Client[] | null>(null)
  const [wallets, setWallets] = useState<Record<string, Wallet>>({})
  const [admins, setAdmins] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [removing, setRemoving] = useState<Client | null>(null)
  const [notice, setNotice] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!db) return
    const stopUsers = onSnapshot(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(SHOWN)),
      snap => setClients(snap.docs.map(d => ({ id: d.id, ...(d.data() as Profile) }))), () => setClients([]))
    const stopWallets = onSnapshot(collection(db, 'wallets'),
      snap => setWallets(Object.fromEntries(snap.docs.map(d => [d.id, { htg: Number(d.data().htg ?? 0), usd: Number(d.data().usd ?? 0) }]))), () => setWallets({}))
    const stopAdmins = onSnapshot(collection(db, 'admins'), snap => setAdmins(new Set(snap.docs.map(d => d.id))), () => setAdmins(new Set()))
    return () => { stopUsers(); stopWallets(); stopAdmins() }
  }, [])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (clients ?? []).filter(c => !q || [c.fullName, c.email, c.phone].some(v => v?.toLowerCase().includes(q)))
  }, [clients, search])

  return <div className="gallery-admin clients-admin">
    <ClientStats version={version} withBalance={Object.values(wallets).filter(w => w.htg > 0 || w.usd > 0).length} />
    <div className="clients-tools">
      <div className="field client-search"><div className="field-control"><Search size={18} className="field-icon" aria-hidden="true" />
        <input type="search" placeholder="Rechercher par nom, e-mail ou téléphone" value={search} onChange={e => setSearch(e.currentTarget.value)} aria-label="Rechercher un client" /></div></div>
      {clients && <small className="optional">{visible.length} affiché{visible.length > 1 ? 's' : ''}{clients.length >= SHOWN ? ` · les ${SHOWN} inscriptions les plus récentes` : ''}</small>}
    </div>
    {notice && <p className="form-success" role="status">{notice}</p>}
    {clients === null ? <p className="optional">Chargement…</p>
      : visible.length === 0 ? <GlassCard><p>Aucun client trouvé.</p></GlassCard>
      : <ul className="clients-list">{visible.map(c => <ClientRow key={c.id} client={c} wallet={wallets[c.id] ?? { htg: 0, usd: 0 }} adminUid={user?.uid ?? ''}
          isAdmin={admins.has(c.id)} isSelf={c.id === user?.uid} onDelete={() => { setNotice(''); setRemoving(c) }} />)}</ul>}
    {removing && <DeleteDialog client={removing} wallet={wallets[removing.id] ?? { htg: 0, usd: 0 }} onClose={() => setRemoving(null)}
      onDeleted={() => { setNotice(`Le compte de ${removing.fullName || removing.email} a été supprimé.`); setRemoving(null); setVersion(v => v + 1) }} />}
  </div>
}

// Counted by the server over ALL accounts (not only the list shown below).
function ClientStats({ version, withBalance }: { version: number; withBalance: number }) {
  const [counts, setCounts] = useState<{ total: number; week: number; month: number } | null | 'error'>(null)
  useEffect(() => {
    if (!db) return
    const users = collection(db, 'users')
    const now = new Date()
    const since = (d: Date) => getCountFromServer(query(users, where('createdAt', '>=', Timestamp.fromDate(d)))).then(s => s.data().count)
    Promise.all([getCountFromServer(users).then(s => s.data().count), since(new Date(Date.now() - 7 * DAY)), since(new Date(now.getFullYear(), now.getMonth(), 1))])
      .then(([total, week, month]) => setCounts({ total, week, month }), () => setCounts('error'))
  }, [version])
  const n = (v: number | undefined) => (v === undefined ? '…' : v.toLocaleString('fr-FR'))
  const c = counts && counts !== 'error' ? counts : undefined
  return <div className="clients-stats" aria-label="Inscriptions">
    <div className="clients-stat is-main"><Users size={18} aria-hidden="true" /><span>Utilisateurs inscrits</span><strong>{counts === 'error' ? '—' : n(c?.total)}</strong></div>
    <div className="clients-stat"><UserPlus size={16} aria-hidden="true" /><span>7 derniers jours</span><strong>{counts === 'error' ? '—' : n(c?.week)}</strong></div>
    <div className="clients-stat"><UserPlus size={16} aria-hidden="true" /><span>Ce mois</span><strong>{counts === 'error' ? '—' : n(c?.month)}</strong></div>
    <div className="clients-stat"><WalletIcon size={16} aria-hidden="true" /><span>Avec un solde</span><strong>{withBalance.toLocaleString('fr-FR')}</strong></div>
  </div>
}

function ClientRow({ client, wallet, adminUid, isAdmin, isSelf, onDelete }: { client: Client; wallet: Wallet; adminUid: string; isAdmin: boolean; isSelf: boolean; onDelete: () => void }) {
  const [editing, setEditing] = useState(false)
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
      setState('saved'); setEditing(false)
    } catch { setState('error') }
  }

  return <li className={`client-row${editing ? ' is-editing' : ''}`}>
    <div className="client-id">
      <strong>{client.fullName || '—'}{isAdmin && <em className="client-tag">Admin</em>}{client.role === 'agent' && <em className="client-tag">Agent</em>}</strong>
      <small>{client.email}{client.phone ? ` · ${client.phone}` : ''}{client.createdAt ? ` · ${client.createdAt.toDate().toLocaleDateString('fr-FR')}` : ''}</small>
    </div>
    <div className="client-balance"><span>{formatMoney(wallet.htg, 'HTG')}</span>{wallet.usd > 0 && <span>{formatMoney(wallet.usd, 'USD')}</span>}
      {state === 'saved' && <span className="client-ok"><Check size={13} aria-hidden="true" /> Enregistré</span>}</div>
    <div className="client-actions">
      <button type="button" className="icon-chip" aria-label={`Modifier le solde de ${client.fullName || client.email}`} aria-expanded={editing} onClick={() => { setEditing(!editing); setState('idle') }}><Pencil size={15} aria-hidden="true" /></button>
      {!isAdmin && !isSelf && <button type="button" className="icon-chip is-danger" aria-label={`Supprimer le compte de ${client.fullName || client.email}`} onClick={onDelete}><Trash2 size={15} aria-hidden="true" /></button>}
    </div>
    {editing && <div className="client-wallet">
      <label>HTG<input type="number" inputMode="decimal" min={0} step="0.01" value={htg} onChange={e => { setHtg(e.currentTarget.value); setState('idle') }} /></label>
      <label>USD<input type="number" inputMode="decimal" min={0} step="0.01" value={usd} onChange={e => { setUsd(e.currentTarget.value); setState('idle') }} /></label>
      <button type="button" className="button button-primary admin-small" onClick={save} disabled={!dirty || state === 'saving'}>{state === 'saving' ? '…' : 'Enregistrer'}</button>
      {state === 'error' && <span className="client-err">Erreur</span>}
    </div>}
  </li>
}

const BLOCKERS: Record<string, string> = {
  balance: 'il a encore un solde (remettez-le à 0 après l’avoir remboursé)',
  deposit: 'un dépôt attend votre vérification',
  withdrawal: 'un retrait est en cours',
  order: 'une commande ou une recharge n’est pas terminée',
}
const deleteError = (e: unknown) => {
  const err = e as Error & { data?: { blockers?: string[] } }
  if (err.message === 'blocked') return `Suppression impossible : ${(err.data?.blockers ?? []).map(b => BLOCKERS[b] ?? b).join(' ; ')}.`
  if (err.message === 'confirm') return 'L’adresse e-mail saisie ne correspond pas à ce compte.'
  if (err.message === 'target-admin' || err.message === 'self') return 'Un compte administrateur ne peut pas être supprimé ici.'
  if (err.message === 'not-found') return 'Ce compte n’existe plus.'
  if (err.message === 'not-admin' || err.message === 'auth') return 'Action réservée aux administrateurs. Reconnectez-vous.'
  return 'La suppression n’a pas pu être faite. Vérifiez votre connexion et réessayez.'
}

async function deleteAccount(uid: string, confirmEmail: string) {
  const user = auth?.currentUser
  if (!user) throw new Error('auth')
  const r = await fetch('/api/users/delete', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ uid, confirmEmail }) })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(String(data.error ?? 'server')), { data })
}

function DeleteDialog({ client, wallet, onClose, onDeleted }: { client: Client; wallet: Wallet; onClose: () => void; onDeleted: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); return () => d?.close() }, [])
  const matches = typed.trim().toLowerCase() === (client.email ?? '').trim().toLowerCase() && Boolean(client.email)
  const hasMoney = wallet.htg > 0 || wallet.usd > 0
  const submit = async () => {
    if (!matches || busy) return
    setBusy(true); setError('')
    try { await deleteAccount(client.id, typed.trim()); onDeleted() } catch (e) { setError(deleteError(e)); setBusy(false) }
  }
  return <dialog ref={box} className="client-delete" aria-labelledby="client-delete-titre" onCancel={e => { if (busy) e.preventDefault() }} onClose={onClose}>
    <div className="client-delete-head">
      <span className="client-delete-icon"><AlertTriangle size={20} aria-hidden="true" /></span>
      <h2 id="client-delete-titre">Supprimer ce compte ?</h2>
      <button type="button" className="icon-chip" aria-label="Fermer" disabled={busy} onClick={() => box.current?.close()}><X size={16} aria-hidden="true" /></button>
    </div>
    <p><strong>{client.fullName || '—'}</strong><br /><small>{client.email}{client.phone ? ` · ${client.phone}` : ''}</small></p>
    <ul className="client-delete-list">
      <li>La personne ne pourra plus se connecter. Son profil, son PIN et ses réglages sont effacés.</li>
      <li>Ses commandes, dépôts, retraits et formations restent dans l’historique.</li>
      <li>Cette action est définitive et notée dans le journal admin.</li>
    </ul>
    {hasMoney && <p className="form-error">Ce compte a encore {formatMoney(wallet.htg, 'HTG')}{wallet.usd > 0 ? ` et ${formatMoney(wallet.usd, 'USD')}` : ''} : remboursez-le et remettez le solde à 0 avant de le supprimer.</p>}
    <label className="client-delete-confirm">Pour confirmer, tapez l’adresse e-mail du compte
      <input type="email" autoComplete="off" spellCheck={false} placeholder={client.email} value={typed} onChange={e => setTyped(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') void submit() }} />
    </label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="button button-ghost" disabled={busy} onClick={() => box.current?.close()}>Annuler</button>
      <button type="button" className="button button-danger" disabled={!matches || busy || hasMoney} onClick={submit}><Trash2 size={16} aria-hidden="true" /> {busy ? 'Suppression…' : 'Supprimer définitivement'}</button>
    </div>
  </dialog>
}
