import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { disablePush, enablePush, pushState, testPush } from './push'
import type { PushState } from './push'

// "Notifications sur cet appareil": each admin phone or computer is turned on separately.
const texts: Record<PushState, string> = {
  on: 'Activées sur cet appareil. Vous recevez une notification à chaque nouveau dépôt, retrait, paiement à vérifier, recharge à effectuer, avis client, examen à corriger ou demande de certificat.',
  off: 'Recevez une notification sur cet appareil, même quand l’application est fermée, à chaque nouvelle demande à traiter.',
  denied: 'Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur (icône de cadenas à côté de l’adresse, ou Réglages → Notifications), puis rouvrez l’admin.',
  'ios-install': 'Sur iPhone et iPad, installez d’abord l’application : bouton Partager → « Sur l’écran d’accueil », puis ouvrez Genius Admin depuis l’icône et activez les notifications ici.',
  unsupported: 'Ce navigateur ne permet pas les notifications. Utilisez Chrome, Edge, Samsung Internet ou Firefox, ou l’application installée.',
}

export function PushCard() {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')) }, [])

  const run = async (action: () => Promise<PushState | void>, done: string) => {
    setBusy(true); setStatus(null)
    try {
      const next = await action()
      if (next) setState(next)
      if (!next || next === 'on' || next === 'off') setStatus({ ok: true, text: done })
    } catch {
      setStatus({ ok: false, text: 'Opération impossible. Vérifiez votre connexion puis réessayez.' })
    } finally { setBusy(false) }
  }

  if (!state) return null
  const Icon = state === 'on' ? BellRing : state === 'off' ? Bell : BellOff
  return <GlassCard className="admin-card push-card">
    <h2><Icon size={18} aria-hidden="true" /> Notifications sur cet appareil</h2>
    <p className="optional">{texts[state]}</p>
    {status && <p className={status.ok ? 'form-success' : 'form-error'} role="status">{status.text}</p>}
    <div className="form-actions">
      {state === 'off' && <button type="button" className="button button-primary" disabled={busy} onClick={() => void run(enablePush, 'Notifications activées. Une notification de test peut être envoyée.')}>
        <Bell size={16} aria-hidden="true" /> {busy ? 'Activation…' : 'Activer les notifications'}</button>}
      {state === 'on' && <>
        <button type="button" className="button button-primary" disabled={busy} onClick={() => void run(testPush, 'Notification de test envoyée : elle doit apparaître dans quelques secondes.')}>
          <BellRing size={16} aria-hidden="true" /> {busy ? 'Envoi…' : 'Envoyer une notification de test'}</button>
        <button type="button" className="button button-ghost" disabled={busy} onClick={() => void run(disablePush, 'Notifications désactivées sur cet appareil.')}>
          <BellOff size={16} aria-hidden="true" /> Désactiver</button>
      </>}
    </div>
  </GlassCard>
}
