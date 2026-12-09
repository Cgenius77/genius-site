// Certificate PDF, drawn in the browser from the certificate the SERVER issued (certificates/{code}).
// Its authenticity does not rely on the file: the QR code and the code lead to the public verification
// page, which asks the server. Loaded only when the student downloads the certificate.
import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import type { Certificate, Signatory } from './exams'

const SITE = 'https://geniusagency.net'
export const verifyUrl = (code: string) => `${SITE}/certificat/${encodeURIComponent(code)}`

async function imageData(url: string) {
  const blob = await (await fetch(url)).blob()
  return new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(blob) })
}
const dateLong = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

export async function certificatePdf(c: Certificate, sign: Signatory) {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const W = 297, H = 210, ink = '#14142b', accent = '#6c4cf1', muted = '#5b5b76'
  pdf.setProperties({ title: `Certificat ${c.code}`, subject: c.formationTitle, author: 'Genius Agency HT', creator: 'Genius Agency HT' })
  // Frame
  pdf.setFillColor('#ffffff'); pdf.rect(0, 0, W, H, 'F')
  pdf.setDrawColor(accent); pdf.setLineWidth(1.6); pdf.rect(8, 8, W - 16, H - 16)
  pdf.setLineWidth(0.3); pdf.rect(12, 12, W - 24, H - 24)
  // Logo
  try { pdf.addImage(await imageData('/logo-480.png'), 'PNG', W / 2 - 14, 18, 28, 28) } catch { /* logo optional */ }
  pdf.setTextColor(ink)
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.text('GENIUS AGENCY ACADEMY', W / 2, 54, { align: 'center', charSpace: 1.2 })
  pdf.setFontSize(30); pdf.setTextColor(accent); pdf.text('CERTIFICAT DE RÉUSSITE', W / 2, 70, { align: 'center' })
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(13); pdf.setTextColor(muted); pdf.text('Ce certificat est décerné à', W / 2, 84, { align: 'center' })
  pdf.setFont('times', 'bolditalic'); pdf.setFontSize(30); pdf.setTextColor(ink)
  pdf.text(c.studentName || '—', W / 2, 100, { align: 'center', maxWidth: W - 70 })
  pdf.setDrawColor('#d9d6ee'); pdf.setLineWidth(0.4); pdf.line(W / 2 - 70, 104, W / 2 + 70, 104)
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(13); pdf.setTextColor(muted)
  pdf.text('pour avoir suivi et réussi la formation', W / 2, 116, { align: 'center' })
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(19); pdf.setTextColor(ink)
  pdf.text(pdf.splitTextToSize(c.formationTitle, W - 80) as string[], W / 2, 128, { align: 'center' })
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(12); pdf.setTextColor(muted)
  pdf.text(`Délivré le ${dateLong(c.issuedAt || Date.now())}`, W / 2, 146, { align: 'center' })
  // Signature (left)
  const sx = 40, sy = 168
  if (sign.signature.startsWith('data:image/')) { try { pdf.addImage(sign.signature, sign.signature.includes('png') ? 'PNG' : 'JPEG', sx, sy - 22, 50, 18) } catch { /* bad image */ } }
  pdf.setDrawColor(ink); pdf.setLineWidth(0.3); pdf.line(sx, sy, sx + 60, sy)
  pdf.setTextColor(ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.text(sign.signatoryName || 'Genius Agency HT', sx, sy + 6)
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(muted); pdf.text(sign.signatoryTitle || 'Signature autorisée', sx, sy + 11)
  // QR + code (right)
  const qr = await QRCode.toDataURL(verifyUrl(c.code), { margin: 0, width: 300, errorCorrectionLevel: 'M' })
  pdf.addImage(qr, 'PNG', W - 70, sy - 30, 30, 30)
  pdf.setFontSize(9); pdf.setTextColor(muted)
  pdf.text(`N° ${c.code}`, W - 55, sy + 5, { align: 'center' })
  pdf.text('Vérifier : geniusagency.net/certificat', W - 55, sy + 10, { align: 'center' })
  pdf.save(`certificat-${c.code}.pdf`)
}
