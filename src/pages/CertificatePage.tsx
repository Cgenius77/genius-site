import { useEffect, useState } from 'react'
import { Award, BadgeCheck, Download, Search, ShieldAlert, ShieldX } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { useAuth } from '../lib/auth'
import { codeOf, useCertificate, useSignatory, verifyCertificate } from '../lib/exams'
import type { Verification } from '../lib/exams'
import { navigate, routeParam } from '../router'

// Public page /certificat/{code}: anyone (an employer…) can check that a certificate is authentic.
// The answer comes from the server and shows only what is printed on the certificate, with the name
// partially hidden. The holder, when signed in, can also download the PDF.
const dateLong = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

export function CertificatePage() {
  const code = routeParam().trim().toUpperCase()
  const [input, setInput] = useState(code)
  const [v, setV] = useState<Verification | null>(null)
  const [error, setError] = useState('')
  const { user } = useAuth()
  const mine = useCertificate(code, Boolean(user && code))
  const sign = useSignatory()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!code) { setV(null); return }
    setV(null); setError('')
    verifyCertificate(code).then(setV).catch(e => setError(codeOf(e) === 'too-many' ? 'Trop de vérifications : réessayez dans une minute.' : 'Vérification impossible pour le moment. Réessayez.'))
  }, [code])

  const download = async () => {
    if (!mine || !sign) return
    setBusy(true)
    try { const { certificatePdf } = await import('../lib/certificate-pdf'); await certificatePdf(mine, sign) } catch { setError('Le PDF n’a pas pu être créé. Réessayez.') }
    setBusy(false)
  }

  return <section className="shell section checkout">
    <GlassCard className="checkout-card cert-verify">
      <h1 className="checkout-title"><Award size={26} aria-hidden="true" /> Vérification de certificat</h1>
      <form className="cert-search" onSubmit={e => { e.preventDefault(); const c = input.trim().toUpperCase(); if (c) navigate(`/certificat/${encodeURIComponent(c)}`) }}>
        <label htmlFor="cert-code" className="sr-only">Numéro du certificat</label>
        <input id="cert-code" value={input} onChange={e => setInput(e.currentTarget.value)} placeholder="GA-2026-XXXXXXXX" autoComplete="off" spellCheck={false} />
        <button type="submit" className="button button-primary"><Search size={16} aria-hidden="true" /> Vérifier</button>
      </form>
      {!code ? <p className="auth-subtitle">Saisissez le numéro inscrit sur le certificat, ou scannez son QR code.</p>
        : error ? <p className="form-error" role="alert">{error}</p>
        : !v ? <p className="optional">Vérification…</p>
        : !v.found ? <div className="cert-result is-bad"><ShieldX size={36} aria-hidden="true" /><div><strong>Certificat introuvable</strong><p>Aucun certificat Genius Agency ne porte le numéro {code}. Vérifiez la saisie.</p></div></div>
        : v.status === 'revoked' ? <div className="cert-result is-bad"><ShieldAlert size={36} aria-hidden="true" /><div><strong>Certificat révoqué</strong><p>Le certificat {v.code} ({v.formationTitle}) a été annulé par Genius Agency et n’est plus valable.</p></div></div>
        : <div className="cert-result is-ok"><BadgeCheck size={36} aria-hidden="true" /><div>
            <strong>Certificat authentique</strong>
            <dl><dt>Titulaire</dt><dd>{v.holder}</dd><dt>Formation</dt><dd>{v.formationTitle}</dd><dt>Délivré le</dt><dd>{v.issuedAt ? dateLong(v.issuedAt) : '—'}</dd><dt>Numéro</dt><dd>{v.code}</dd></dl>
            <p className="field-hint">Délivré par Genius Agency HT. Pour protéger la vie privée, le nom est partiellement masqué.</p>
          </div></div>}
      {mine && mine.status === 'valid' && <div className="cert-owner">
        <p className="field-hint">C’est votre certificat : {mine.studentName ? `établi au nom de ${mine.studentName}` : 'ajoutez votre nom complet dans votre compte avant de le télécharger'}.</p>
        <button type="button" className="button button-primary" disabled={busy || !sign} onClick={() => void download()}><Download size={16} aria-hidden="true" /> {busy ? 'Création du PDF…' : 'Télécharger le PDF'}</button>
      </div>}
    </GlassCard>
  </section>
}
