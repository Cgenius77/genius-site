import { lazy, Suspense, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, Ban, Bell, Download, KeyRound, MonitorSmartphone, RotateCcw, Search, Send, ShieldAlert, ShieldCheck } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { formatAmount, useAllOrders } from '../lib/store'
import {
  dateFr, downloadCsv, grantAccess, isActive, sendNotification, setAccessStatus, sourceLabel, stateLabel, stateOf,
  useAdminFormations, useAdminLogs, useAllEnrollments, useAllProgress, useSentNotifications, useStudents, ACTIVE_DAYS,
  resetSessions, saveMaxSessions, useAcademySettings, useUserSessions,
} from './academyAdmin'
import type { AdminEnrollment, AdminProgress, Student, StudentState } from './academyAdmin'
import type { Formation } from '../lib/formations'
import { AcademyOverview } from './AcademyOverview'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { NOTIF_KINDS, useNotifSettings } from '../lib/notifications'
import type { NotifSettings } from '../lib/notifications'

type Tab = 'etudiants' | 'inscriptions' | 'stats' | 'examens' | 'corrections' | 'certificats' | 'notifications' | 'securite' | 'journal'
// Exams and certificates: loaded only when one of their tabs is opened.
const AssessmentsView = lazy(() => import('./AssessmentsManager').then(m => ({ default: m.AssessmentsView })))
const tabs: { id: Tab; label: string }[] = [
  { id: 'etudiants', label: 'Étudiants' }, { id: 'inscriptions', label: 'Inscriptions' }, { id: 'stats', label: 'Tableau de bord' },
  { id: 'examens', label: 'Examens' }, { id: 'corrections', label: 'Corrections' }, { id: 'certificats', label: 'Certificats' },
  { id: 'notifications', label: 'Notifications' }, { id: 'securite', label: 'Sécurité' }, { id: 'journal', label: 'Journal' },
]
type Period = 'all' | '7' | '30' | '90' | '365'
const periods: { id: Period; label: string }[] = [{ id: 'all', label: 'Toute la période' }, { id: '7', label: '7 jours' }, { id: '30', label: '30 jours' }, { id: '90', label: '90 jours' }, { id: '365', label: '12 mois' }]
const inPeriod = (t: number, p: Period) => p === 'all' || (t > 0 && Date.now() - t <= Number(p) * 864e5)

// One row per enrollment, with the real progress (lessons that still exist and are marked as finished).
type Row = AdminEnrollment & { student?: Student; formation?: Formation; done: number; total: number; percent: number; state: StudentState; lastActivity: number; active: boolean }
function useRows() {
  const students = useStudents(), enrollments = useAllEnrollments(), progress = useAllProgress(), formations = useAdminFormations()
  const rows = useMemo<Row[] | null>(() => {
    if (!students || !enrollments || !progress || !formations) return null
    const prog = new Map<string, AdminProgress>(progress.map(p => [`${p.userId}_${p.formationId}`, p]))
    return enrollments.map(e => {
      const p = prog.get(e.id), formation = formations.find(f => f.id === e.formationId)
      const total = formation?.lessonCount ?? 0, done = Math.min(p?.completed.length ?? 0, total)
      const lastActivity = Math.max(p?.updatedAt ?? 0, e.createdAt)
      return { ...e, student: students.find(s => s.id === e.userId), formation, done, total, percent: total ? Math.round(done / total * 100) : 0, state: stateOf(done, total), lastActivity: p?.updatedAt ?? 0, active: isActive(lastActivity) && e.status === 'active' }
    }).sort((a, b) => b.createdAt - a.createdAt)
  }, [students, enrollments, progress, formations])
  return { rows, students, formations }
}

export function AcademyManager({ adminUid }: { adminUid: string }) {
  const [tab, setTab] = useState<Tab>('etudiants')
  const data = useRows()
  return <div className="gallery-admin academy">
    <div className="gallery-admin-head"><div><h3>Genius Agency Academy</h3><p className="field-hint">Étudiants, accès, progression, examens, certificats et notifications. Chaque modification est enregistrée dans le journal par le serveur.</p></div></div>
    <div className="tabs" role="tablist">{tabs.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
    {tab === 'examens' || tab === 'corrections' || tab === 'certificats' ? <Suspense fallback={<p className="optional">Chargement…</p>}><AssessmentsView view={tab} adminUid={adminUid} /></Suspense>
      : data.rows === null ? <p className="optional">Chargement…</p>
      : tab === 'etudiants' ? <Students rows={data.rows} students={data.students ?? []} formations={data.formations ?? []} adminUid={adminUid} />
      : tab === 'inscriptions' ? <Enrollments rows={data.rows} formations={data.formations ?? []} adminUid={adminUid} />
      : tab === 'stats' ? <><AcademyOverview rows={data.rows} formations={data.formations ?? []} /><Stats rows={data.rows} formations={data.formations ?? []} /></>
      : tab === 'notifications' ? <Notifications rows={data.rows} students={data.students ?? []} formations={data.formations ?? []} adminUid={adminUid} />
      : tab === 'securite' ? <Security students={data.students ?? []} adminUid={adminUid} />
      : <Journal students={data.students ?? []} />}
  </div>
}

// ---------- Students ----------
function Students({ rows, students, formations, adminUid }: { rows: Row[]; students: Student[]; formations: Formation[]; adminUid: string }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return students.map(st => {
      const mine = rows.filter(r => r.userId === st.id)
      return { st, mine, last: Math.max(0, ...mine.map(r => r.lastActivity)) }
    }).filter(x => !s || [x.st.fullName, x.st.email, x.st.phone].some(v => v.toLowerCase().includes(s)))
      .sort((a, b) => b.mine.length - a.mine.length || b.st.createdAt - a.st.createdAt)
  }, [rows, students, q])
  const current = open ? students.find(s => s.id === open) : undefined
  if (current) return <StudentDetail student={current} rows={rows.filter(r => r.userId === current.id)} formations={formations} adminUid={adminUid} onBack={() => setOpen(null)} />
  const exportCsv = () => downloadCsv('etudiants', ['Nom', 'E-mail', 'Téléphone', 'Inscrit le', 'Formations', 'Progression moyenne (%)', 'Dernière activité'],
    list.map(({ st, mine, last }) => [st.fullName, st.email, st.phone, dateFr(st.createdAt), mine.map(r => r.formation?.title || r.formationName).join(' | '),
      mine.length ? Math.round(mine.reduce((n, r) => n + r.percent, 0) / mine.length) : '', dateFr(last)]))
  return <GlassCard className="auth-card">
    <div className="academy-tools">
      <div className="field client-search"><div className="field-control"><Search size={18} className="field-icon" aria-hidden="true" />
        <input type="search" placeholder="Nom, e-mail ou téléphone" value={q} onChange={e => setQ(e.currentTarget.value)} aria-label="Rechercher un étudiant" /></div></div>
      <button type="button" className="chip" onClick={exportCsv}><Download size={14} aria-hidden="true" /> Exporter (CSV)</button>
    </div>
    <p className="field-hint">{list.length} compte{list.length > 1 ? 's' : ''} · {list.filter(x => x.mine.length).length} avec au moins une formation</p>
    <div className="academy-table-wrap"><table className="academy-table">
      <thead><tr><th>Étudiant</th><th>Inscrit le</th><th>Formations</th><th>Dernière activité</th><th /></tr></thead>
      <tbody>{list.map(({ st, mine, last }) => <tr key={st.id}>
        <td><strong>{st.fullName || '(sans nom)'}</strong><small>{st.email}{st.phone && ` · ${st.phone}`}</small></td>
        <td>{dateFr(st.createdAt)}</td>
        <td>{mine.length ? mine.map(r => <span key={r.id} className={`academy-pill ${r.status === 'suspended' ? 'is-off' : ''}`}>{r.formation?.title || r.formationName} · {r.percent} %</span>) : <span className="optional">—</span>}</td>
        <td>{dateFr(last)}</td>
        <td><button type="button" className="chip" onClick={() => setOpen(st.id)}>Ouvrir</button></td>
      </tr>)}</tbody>
    </table></div>
  </GlassCard>
}

function StudentDetail({ student, rows, formations, adminUid, onBack }: { student: Student; rows: Row[]; formations: Formation[]; adminUid: string; onBack: () => void }) {
  const { orders } = useAllOrders(true)
  const payments = (orders ?? []).filter(o => o.userId === student.id)
  const [fid, setFid] = useState('')
  const [free, setFree] = useState(false)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(true); setMsg(null)
    try { await action(); setMsg({ ok: true, text: label }) } catch { setMsg({ ok: false, text: 'Action refusée ou connexion perdue. Réessayez.' }) }
    setBusy(false)
  }
  const grant = () => {
    const formation = formations.find(f => f.id === fid)
    if (!formation) { setMsg({ ok: false, text: 'Choisissez une formation.' }); return }
    if (!window.confirm(`Donner à ${student.fullName || student.email} l’accès à « ${formation.title} »${free ? ' gratuitement' : ''} ?`)) return
    void run('Accès accordé.', () => grantAccess({ userId: student.id, formation, free, note, adminUid }))
  }
  return <div className="academy-detail">
    <button type="button" className="back-link fm-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Tous les étudiants</button>
    <GlassCard className="auth-card">
      <h3>{student.fullName || '(sans nom)'}</h3>
      <p className="field-hint">{student.email}{student.phone && ` · ${student.phone}`} · compte créé le {dateFr(student.createdAt)}</p>
    </GlassCard>

    <GlassCard className="auth-card">
      <h3>Formations et progression</h3>
      {rows.length === 0 ? <p className="optional">Aucune formation.</p> : <div className="academy-table-wrap"><table className="academy-table">
        <thead><tr><th>Formation</th><th>Accès</th><th>Progression</th><th>Leçons terminées</th><th>Dernière activité</th><th /></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id}>
          <td><strong>{r.formation?.title || r.formationName}</strong><small>{sourceLabel(r.source)} · depuis le {dateFr(r.createdAt)}</small></td>
          <td><span className={`status ${r.status === 'active' ? 'status-paid' : 'status-rejected'}`}>{r.status === 'active' ? 'Actif' : 'Suspendu'}</span></td>
          <td><span className="academy-bar"><span style={{ width: `${r.percent}%` }} /></span>{r.percent} % · {stateLabel[r.state]}</td>
          <td>{r.done} / {r.total}</td>
          <td>{dateFr(r.lastActivity)}</td>
          <td>{r.status === 'active'
            ? <button type="button" className="chip chip-danger" disabled={busy} onClick={() => { const why = window.prompt(`Suspendre l’accès à « ${r.formation?.title || r.formationName} » ? Raison (facultatif) :`); if (why !== null) void run('Accès suspendu.', () => setAccessStatus(r.id, 'suspended', why, adminUid)) }}><Ban size={14} aria-hidden="true" /> Suspendre</button>
            : <button type="button" className="chip" disabled={busy} onClick={() => { if (window.confirm('Rétablir cet accès ?')) void run('Accès rétabli.', () => setAccessStatus(r.id, 'active', '', adminUid)) }}><RotateCcw size={14} aria-hidden="true" /> Rétablir</button>}</td>
        </tr>)}</tbody>
      </table></div>}
    </GlassCard>

    <GlassCard className="auth-card">
      <h3><KeyRound size={18} aria-hidden="true" /> Accorder un accès</h3>
      <div className="fm-row2">
        <div className="field"><label htmlFor="ac-f">Formation</label><div className="field-control"><select id="ac-f" className="fm-select" value={fid} onChange={e => setFid(e.currentTarget.value)}>
          <option value="">Choisir…</option>{formations.map(f => <option key={f.id} value={f.id}>{f.title}{f.published ? '' : ' (masquée)'}</option>)}</select></div></div>
        <div className="field"><label htmlFor="ac-note">Note interne <span className="optional">(facultatif)</span></label><div className="field-control"><input id="ac-note" maxLength={300} value={note} onChange={e => setNote(e.currentTarget.value)} placeholder="Ex. payé en espèces le 09/12" /></div></div>
      </div>
      <label className="check"><input type="checkbox" checked={free} onChange={e => setFree(e.currentTarget.checked)} /><span>Inscription gratuite (aucun paiement)</span></label>
      <p className="field-hint">Aucun solde n’est débité et aucune commande n’est créée. L’action est enregistrée dans le journal.</p>
      <button type="button" className="button button-primary" disabled={busy || !fid} onClick={grant}>Donner l’accès</button>
      {msg && <p className={msg.ok ? 'form-success' : 'form-error'} role="status">{msg.text}</p>}
    </GlassCard>

    <SessionsCard uid={student.id} />

    <NotifyCard userIds={[student.id]} adminUid={adminUid} label={`Envoyer une notification à ${student.fullName || student.email}`} />

    <GlassCard className="auth-card">
      <h3>Historique des paiements</h3>
      {payments.length === 0 ? <p className="optional">Aucun paiement parmi les 200 dernières demandes.</p> : <ul className="academy-list">{payments.map(o => <li key={o.id}>
        <strong>{o.kind === 'meru' ? 'Recharge Meru' : o.itemName}</strong><span>{formatAmount(o.amount, o.currency)} · {o.method}</span>
        <span className={`status ${o.status === 'paid' ? 'status-paid' : o.status === 'rejected' ? 'status-rejected' : 'status-pending'}`}>{o.status === 'paid' ? 'Validé' : o.status === 'rejected' ? 'Refusé' : 'En attente'}</span>
        <small>{dateFr(o.createdAt?.toMillis() ?? 0)}</small>
      </li>)}</ul>}
    </GlassCard>

    <GlassCard className="auth-card"><h3>Examens et certificats</h3><p className="field-hint">Résultats, corrections et certificats : onglets « Examens », « Corrections » et « Certificats » ci-dessus.</p></GlassCard>
  </div>
}

// ---------- Enrollments ----------
function Enrollments({ rows, formations, adminUid }: { rows: Row[]; formations: Formation[]; adminUid: string }) {
  const [fid, setFid] = useState('all'), [status, setStatus] = useState('all'), [period, setPeriod] = useState<Period>('all')
  const list = rows.filter(r => (fid === 'all' || r.formationId === fid) && (status === 'all' || r.status === status || r.state === status) && inPeriod(r.createdAt, period))
  const exportCsv = () => downloadCsv('inscriptions', ['Étudiant', 'E-mail', 'Formation', 'Date', 'Origine', 'Accès', 'Progression (%)', 'Leçons terminées', 'Dernière activité', 'Note'],
    list.map(r => [r.student?.fullName ?? '', r.student?.email ?? '', r.formation?.title || r.formationName, dateFr(r.createdAt), sourceLabel(r.source), r.status === 'active' ? 'Actif' : 'Suspendu', r.percent, `${r.done}/${r.total}`, dateFr(r.lastActivity), r.note]))
  return <GlassCard className="auth-card">
    <Filters fid={fid} setFid={setFid} formations={formations} period={period} setPeriod={setPeriod}>
      <label className="academy-filter"><span>Statut</span><select value={status} onChange={e => setStatus(e.currentTarget.value)}>
        <option value="all">Tous</option><option value="active">Accès actif</option><option value="suspended">Suspendu</option><option value="non-commence">Pas commencé</option><option value="en-cours">En cours</option><option value="termine">Terminé</option></select></label>
      <button type="button" className="chip" onClick={exportCsv}><Download size={14} aria-hidden="true" /> Exporter (CSV)</button>
    </Filters>
    <p className="field-hint">{list.length} inscription{list.length > 1 ? 's' : ''}</p>
    <div className="academy-table-wrap"><table className="academy-table">
      <thead><tr><th>Étudiant</th><th>Formation</th><th>Date</th><th>Origine</th><th>Progression</th><th>Accès</th></tr></thead>
      <tbody>{list.map(r => <tr key={r.id}>
        <td><strong>{r.student?.fullName || '(compte supprimé)'}</strong><small>{r.student?.email}</small></td>
        <td>{r.formation?.title || r.formationName}</td><td>{dateFr(r.createdAt)}</td><td>{sourceLabel(r.source)}</td>
        <td><span className="academy-bar"><span style={{ width: `${r.percent}%` }} /></span>{r.percent} % · {r.done}/{r.total}</td>
        <td>{r.status === 'active'
          ? <button type="button" className="chip chip-danger" onClick={() => { const why = window.prompt('Suspendre cet accès ? Raison (facultatif) :'); if (why !== null) void setAccessStatus(r.id, 'suspended', why, adminUid) }}><Ban size={14} aria-hidden="true" /> Suspendre</button>
          : <button type="button" className="chip" onClick={() => { if (window.confirm('Rétablir cet accès ?')) void setAccessStatus(r.id, 'active', '', adminUid) }}><RotateCcw size={14} aria-hidden="true" /> Rétablir</button>}</td>
      </tr>)}</tbody>
    </table></div>
  </GlassCard>
}

function Filters({ fid, setFid, formations, period, setPeriod, children }: { fid: string; setFid: (v: string) => void; formations: Formation[]; period: Period; setPeriod: (p: Period) => void; children?: ReactNode }) {
  return <div className="academy-tools">
    <label className="academy-filter"><span>Formation</span><select value={fid} onChange={e => setFid(e.currentTarget.value)}><option value="all">Toutes</option>{formations.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}</select></label>
    <label className="academy-filter"><span>Période</span><select value={period} onChange={e => setPeriod(e.currentTarget.value as Period)}>{periods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
    {children}
  </div>
}

// ---------- Statistics ----------
function Stats({ rows, formations }: { rows: Row[]; formations: Formation[] }) {
  const [fid, setFid] = useState('all'), [period, setPeriod] = useState<Period>('all')
  const scoped = rows.filter(r => inPeriod(r.createdAt, period))
  const perFormation = formations.filter(f => fid === 'all' || f.id === fid).map(f => {
    const rs = scoped.filter(r => r.formationId === f.id)
    return { f, inscrits: rs.length, actifs: rs.filter(r => r.active).length, inactifs: rs.filter(r => !r.active).length, commences: rs.filter(r => r.state !== 'non-commence').length, termines: rs.filter(r => r.state === 'termine').length, suspendus: rs.filter(r => r.status === 'suspended').length }
  }).sort((a, b) => b.inscrits - a.inscrits)
  const sum = (k: 'inscrits' | 'actifs' | 'inactifs' | 'commences' | 'termines') => perFormation.reduce((n, x) => n + x[k], 0)
  const unique = new Set(scoped.filter(r => fid === 'all' || r.formationId === fid).map(r => r.userId)).size
  const tiles = [['Étudiants uniques', unique], ['Inscriptions', sum('inscrits')], [`Actifs (${ACTIVE_DAYS} j)`, sum('actifs')], ['Inactifs', sum('inactifs')], ['Ont commencé', sum('commences')], ['Ont terminé', sum('termines')]] as const
  return <GlassCard className="auth-card">
    <Filters fid={fid} setFid={setFid} formations={formations} period={period} setPeriod={setPeriod} />
    <p className="field-hint">Chiffres réels calculés à partir des inscriptions et de la progression enregistrée. « Actif » = activité dans les {ACTIVE_DAYS} derniers jours. La période filtre la date d’inscription.</p>
    <div className="academy-tiles">{tiles.map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
    <div className="academy-table-wrap"><table className="academy-table">
      <thead><tr><th>Formation</th><th>Inscrits</th><th>Actifs</th><th>Inactifs</th><th>Ont commencé</th><th>Ont terminé</th><th>Taux de complétion</th></tr></thead>
      <tbody>{perFormation.map(x => <tr key={x.f.id}><td><strong>{x.f.title}</strong>{x.suspendus > 0 && <small>{x.suspendus} accès suspendu{x.suspendus > 1 ? 's' : ''}</small>}</td>
        <td>{x.inscrits}</td><td>{x.actifs}</td><td>{x.inactifs}</td><td>{x.commences}</td><td>{x.termines}</td><td>{x.inscrits ? Math.round(x.termines / x.inscrits * 100) : 0} %</td></tr>)}</tbody>
    </table></div>
  </GlassCard>
}

// ---------- Notifications ----------
function NotifyCard({ userIds, adminUid, label }: { userIds: string[]; adminUid: string; label: string }) {
  const [title, setTitle] = useState(''), [body, setBody] = useState(''), [link, setLink] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false)
  const send = async () => {
    if (!title.trim() || userIds.length === 0) return
    if (userIds.length > 1 && !window.confirm(`Envoyer cette notification à ${userIds.length} étudiants ?`)) return
    setBusy(true); setMsg(null)
    try { await sendNotification({ userIds, title, body, link, adminUid }); setMsg({ ok: true, text: `Notification envoyée (${userIds.length}).` }); setTitle(''); setBody(''); setLink('') }
    catch { setMsg({ ok: false, text: 'Échec de l’envoi.' }) }
    setBusy(false)
  }
  return <GlassCard className="auth-card">
    <h3><Bell size={18} aria-hidden="true" /> {label}</h3>
    <div className="field"><label htmlFor={`nt-t-${label}`}>Titre</label><div className="field-control"><input id={`nt-t-${label}`} maxLength={120} value={title} onChange={e => setTitle(e.currentTarget.value)} placeholder="Ex. Nouvelle leçon disponible" /></div></div>
    <div className="field"><label htmlFor={`nt-b-${label}`}>Message</label><textarea id={`nt-b-${label}`} className="fm-textarea" rows={3} maxLength={1000} value={body} onChange={e => setBody(e.currentTarget.value)} /></div>
    <div className="field"><label htmlFor={`nt-l-${label}`}>Lien <span className="optional">(facultatif, ex. /cours/design-graphique)</span></label><div className="field-control"><input id={`nt-l-${label}`} maxLength={200} value={link} onChange={e => setLink(e.currentTarget.value)} /></div></div>
    <p className="field-hint">La notification apparaît dans le compte de l’étudiant (« Mon compte »).</p>
    <button type="button" className="button button-primary" disabled={busy || !title.trim() || userIds.length === 0} onClick={send}><Send size={16} aria-hidden="true" /> Envoyer</button>
    {msg && <p className={msg.ok ? 'form-success' : 'form-error'} role="status">{msg.text}</p>}
  </GlassCard>
}

// Automatic notifications sent by the server (phase 10): one switch per kind + reminder delay.
function AutoNotifications({ adminUid }: { adminUid: string }) {
  const s = useNotifSettings()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const save = (patch: Partial<NotifSettings>) => {
    if (!s || !db) return
    setDoc(doc(db, 'settings', 'notifications'), { ...s, ...patch, updatedAt: serverTimestamp(), updatedBy: adminUid })
      .then(() => setMsg({ ok: true, text: 'Enregistré.' })).catch(() => setMsg({ ok: false, text: 'Action refusée ou connexion perdue.' }))
  }
  return <GlassCard className="auth-card">
    <h3><Bell size={18} aria-hidden="true" /> Notifications automatiques</h3>
    <p className="field-hint">Envoyées par le serveur dans le compte de l’étudiant, une seule fois par événement. Les types marqués « au choix » peuvent aussi être coupés par l’étudiant dans son compte.</p>
    {s === null ? <p className="optional">Chargement…</p> : <>
      <ul className="academy-list">{NOTIF_KINDS.map(k => <li key={k.key}><strong>{k.label}</strong><span>{k.optional ? 'au choix de l’étudiant' : 'toujours (si activé)'}</span>
        <button type="button" className={`chip${s[k.key] ? ' chip-active' : ''}`} aria-pressed={s[k.key]} onClick={() => save({ [k.key]: !s[k.key] })}>{s[k.key] ? 'Activé' : 'Désactivé'}</button></li>)}</ul>
      <p className="field-hint">Rappel envoyé après combien de jours sans activité (une fois par période, tant que la formation n’est pas terminée) :</p>
      <div className="academy-tools">{[3, 7, 14, 30].map(v => <button key={v} type="button" className={`chip${s.reminderDays === v ? ' chip-active' : ''}`} aria-pressed={s.reminderDays === v} onClick={() => s.reminderDays !== v && save({ reminderDays: v })}>{v} jours</button>)}</div>
    </>}
    {msg && <p className={msg.ok ? 'form-success' : 'form-error'} role="status">{msg.text}</p>}
  </GlassCard>
}

function Notifications({ rows, students, formations, adminUid }: { rows: Row[]; students: Student[]; formations: Formation[]; adminUid: string }) {
  const [fid, setFid] = useState('')
  const sent = useSentNotifications()
  const targets = [...new Set(rows.filter(r => r.formationId === fid && r.status === 'active').map(r => r.userId))]
  return <div className="academy-detail">
    <AutoNotifications adminUid={adminUid} />
    <GlassCard className="auth-card">
      <h3>Destinataires</h3>
      <div className="field"><label htmlFor="nt-f">Étudiants inscrits à</label><div className="field-control"><select id="nt-f" className="fm-select" value={fid} onChange={e => setFid(e.currentTarget.value)}>
        <option value="">Choisir une formation…</option>{formations.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}</select></div></div>
      <p className="field-hint">{fid ? `${targets.length} étudiant${targets.length > 1 ? 's' : ''} avec un accès actif.` : 'Pour écrire à un seul étudiant, ouvrez sa fiche dans l’onglet Étudiants.'}</p>
    </GlassCard>
    {fid && <NotifyCard userIds={targets} adminUid={adminUid} label="Notification groupée" />}
    <GlassCard className="auth-card">
      <h3>Notifications envoyées</h3>
      {sent === null ? <p className="optional">Chargement…</p> : sent.length === 0 ? <p className="optional">Aucune notification.</p> :
        <ul className="academy-list">{sent.map(n => <li key={n.id}><strong>{n.title}</strong><span>{students.find(s => s.id === n.userId)?.fullName ?? n.userId}</span>
          <span className={`status ${n.read ? 'status-paid' : 'status-pending'}`}>{n.read ? 'Lue' : 'Non lue'}</span><small>{dateFr(n.createdAt)}</small></li>)}</ul>}
    </GlassCard>
  </div>
}

// ---------- Administration log ----------
const collectionLabel: Record<string, string> = { enrollments: 'Inscription', orders: 'Commande', wallets: 'Solde', formations: 'Formation', userSessions: 'Sécurité (sessions)', bunnyVideos: 'Vidéo' }
const actionLabel: Record<string, string> = { create: 'création', update: 'modification', delete: 'suppression', suspicious: 'activité suspecte' }
function Journal({ students }: { students: Student[] }) {
  const logs = useAdminLogs()
  const [kind, setKind] = useState('all')
  const name = (uid: string) => students.find(s => s.id === uid)?.fullName || uid.slice(0, 8)
  const list = (logs ?? []).filter(l => kind === 'all' || l.collection === kind)
  const show = (v: Record<string, unknown> | null) => v ? Object.entries(v).map(([k, x]) => `${k}: ${typeof x === 'object' ? JSON.stringify(x) : String(x)}`).join(' · ') : '—'
  return <GlassCard className="auth-card">
    <div className="academy-tools"><label className="academy-filter"><span>Type</span><select value={kind} onChange={e => setKind(e.currentTarget.value)}>
      <option value="all">Tout</option>{Object.entries(collectionLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
    <p className="field-hint">Écrit uniquement par le serveur : impossible à modifier ou effacer depuis le site. 300 dernières entrées.</p>
    {logs === null ? <p className="optional">Chargement…</p> : list.length === 0 ? <p className="optional">Aucune entrée pour le moment.</p> :
      <div className="academy-table-wrap"><table className="academy-table">
        <thead><tr><th>Date</th><th>Action</th><th>Par</th><th>Concerne</th><th>Changement</th></tr></thead>
        <tbody>{list.map(l => <tr key={l.id}>
          <td>{l.at ? new Date(l.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '…'}</td>
          <td><strong>{collectionLabel[l.collection] ?? l.collection}</strong><small>{actionLabel[l.action] ?? l.action}</small></td>
          <td>{l.actorRole === 'admin' ? 'Admin' : l.actorRole === 'utilisateur' ? `Client · ${name(l.actorId)}` : 'Serveur'}</td>
          <td>{l.userId ? name(l.userId) : '—'}</td>
          <td><small>{l.action === 'update' ? `${show(l.before)} → ${show(l.after)}` : show(l.after ?? l.before)}</small></td>
        </tr>)}</tbody>
      </table></div>}
  </GlassCard>
}

// ---------- Security (phase 08) ----------
function SessionsCard({ uid }: { uid: string }) {
  const s = useUserSessions(uid)
  const [msg, setMsg] = useState('')
  return <GlassCard className="auth-card">
    <h3><MonitorSmartphone size={18} aria-hidden="true" /> Appareils</h3>
    {s === undefined ? <p className="optional">Chargement…</p> : s === null ? <p className="optional">Aucune session enregistrée (aucune limite active, ou cours pas encore ouvert).</p> : <>
      <p className="field-hint">{s.active.length ? `En train de suivre les cours : ${s.active.map(a => `${a.device} (depuis ${new Date(a.since).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})`).join(', ')}` : 'Aucun appareil en train de suivre les cours.'}{s.refused24h ? ` · ${s.refused24h} appareil${s.refused24h > 1 ? 's' : ''} refusé${s.refused24h > 1 ? 's' : ''} sur 24 h` : ''}</p>
      <button type="button" className="chip" onClick={() => { if (window.confirm('Libérer toutes les places de ce compte ? Les appareils en cours devront rouvrir le cours.')) resetSessions(uid).then(() => setMsg('Sessions réinitialisées.')).catch(() => setMsg('Action refusée.')) }}><RotateCcw size={14} aria-hidden="true" /> Libérer les places</button>
    </>}
    {msg && <p className="form-success" role="status">{msg}</p>}
  </GlassCard>
}

function Security({ students, adminUid }: { students: Student[]; adminUid: string }) {
  const max = useAcademySettings()
  const logs = useAdminLogs()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const alerts = (logs ?? []).filter(l => l.action === 'suspicious')
  const name = (uid: string) => { const st = students.find(x => x.id === uid); return st ? (st.fullName || st.email) : uid.slice(0, 8) }
  const save = (v: number) => {
    if (!window.confirm(v === 0 ? 'Retirer la limite d’appareils ?' : `Limiter chaque compte à ${v} appareil${v > 1 ? 's' : ''} à la fois ? Un élève déjà dans un cours devra simplement le rouvrir.`)) return
    saveMaxSessions(v, adminUid).then(() => setMsg({ ok: true, text: 'Enregistré.' })).catch(() => setMsg({ ok: false, text: 'Action refusée ou connexion perdue.' }))
  }
  return <>
    <GlassCard className="auth-card">
      <h3><ShieldCheck size={18} aria-hidden="true" /> Appareils en même temps</h3>
      <p className="field-hint">Nombre d’appareils pouvant suivre les cours avec un même compte au même moment. Tant que ce nombre est atteint, tout autre appareil est refusé par le serveur : impossible de suivre les cours à plusieurs en même temps avec un seul compte. Une place se libère quand l’élève quitte le cours, ou 5 minutes après la dernière activité (appareil éteint, connexion perdue).</p>
      {max === null ? <p className="optional">Chargement…</p> : <div className="academy-tools">
        {[0, 1, 2, 3].map(v => <button key={v} type="button" className={`chip${max === v ? ' chip-active' : ''}`} aria-pressed={max === v} onClick={() => max !== v && save(v)}>{v === 0 ? 'Sans limite' : `${v} appareil${v > 1 ? 's' : ''}`}</button>)}
      </div>}
      {msg && <p className={msg.ok ? 'form-success' : 'form-error'} role="status">{msg.text}</p>}
    </GlassCard>
    <GlassCard className="auth-card">
      <h3><ShieldAlert size={18} aria-hidden="true" /> Activités suspectes</h3>
      <p className="field-hint">Signalées automatiquement par le serveur : connexions trop rapprochées, tentatives répétées d’ouvrir les cours sur un autre appareil, identifiant de session copié (partage de compte probable).</p>
      {logs === null ? <p className="optional">Chargement…</p> : alerts.length === 0 ? <p className="optional">Aucune activité suspecte.</p> :
        <ul className="academy-list">{alerts.map(l => <li key={l.id}>
          <strong>{name(l.userId)}</strong><span>{String(l.after?.reason ?? '')}</span>
          <small>{l.at ? new Date(l.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''}{l.after?.refused24h ? ` · ${String(l.after.refused24h)} refus / 24 h` : ''}{l.after?.lastDevice ? ` · ${String(l.after.lastDevice)}` : ''}</small>
        </li>)}</ul>}
    </GlassCard>
  </>
}
