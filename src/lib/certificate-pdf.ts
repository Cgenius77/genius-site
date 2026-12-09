// Certificate PDF, drawn in the browser from the certificate the SERVER issued (certificates/{code}).
// Its authenticity does not rely on the file: the QR code and the code lead to the public verification
// page, which asks the server. Loaded only when the certificate is downloaded (or previewed in the admin).
// Design (model, colours, texts) comes from settings/certificates.design, chosen in the admin.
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
// Mix a colour with white (amount 0 = colour, 1 = white), for light backgrounds.
const tint = (hex: string, amount: number) => {
  const n = parseInt(hex.slice(1), 16), mix = (c: number) => Math.round(c + (255 - c) * amount)
  return '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(c => mix(c).toString(16).padStart(2, '0')).join('')
}

// mode 'save' downloads the file; 'url' returns a blob URL (admin preview).
export async function certificatePdf(c: Certificate, sign: Signatory, mode: 'save' | 'url' = 'save') {
  const d = sign.design
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const W = 297, H = 210, muted = '#5b5b76', ink = d.accent, main = d.primary
  pdf.setProperties({ title: `Certificat ${c.code}`, subject: c.formationTitle, author: 'Genius Agency HT', creator: 'Genius Agency HT' })
  const logo = d.showLogo ? await imageData('/logo-480.png').catch(() => '') : ''

  // ----- background and frame, by model -----
  let cx = W / 2, textW = W - 80, top = 18 // centre of the text block, its width, top of the logo
  const serif = d.template === 'elegant'
  pdf.setFillColor('#ffffff'); pdf.rect(0, 0, W, H, 'F')
  if (d.template === 'classique') {
    pdf.setDrawColor(main); pdf.setLineWidth(1.6); pdf.rect(8, 8, W - 16, H - 16)
    pdf.setLineWidth(0.3); pdf.rect(12, 12, W - 24, H - 24)
  } else if (d.template === 'moderne') {
    // Coloured band on the left with the logo; text block on the right.
    pdf.setFillColor(main); pdf.rect(0, 0, 74, H, 'F')
    pdf.setFillColor(tint(main, 0.25)); pdf.rect(74, 0, 3, H, 'F')
    if (logo) { pdf.setFillColor('#ffffff'); pdf.circle(37, 40, 20, 'F'); try { pdf.addImage(logo, 'PNG', 23, 26, 28, 28) } catch { /* logo optional */ } }
    pdf.setTextColor('#ffffff'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10)
    pdf.text(pdf.splitTextToSize(d.header, 56) as string[], 37, 76, { align: 'center' })
    cx = 77 + (W - 77) / 2; textW = W - 77 - 40
  } else {
    // Élégant: light tinted paper, thin double frame with corner squares, serif type.
    pdf.setFillColor(tint(main, 0.93)); pdf.rect(0, 0, W, H, 'F')
    pdf.setDrawColor(ink); pdf.setLineWidth(0.5); pdf.rect(10, 10, W - 20, H - 20)
    pdf.setDrawColor(main); pdf.setLineWidth(0.25); pdf.rect(14, 14, W - 28, H - 28)
    pdf.setFillColor(main)
    for (const [x, y] of [[10, 10], [W - 10, 10], [10, H - 10], [W - 10, H - 10]]) pdf.rect(x - 3, y - 3, 6, 6, 'F')
  }

  // ----- texts -----
  const head = serif ? 'times' : 'helvetica'
  let y = 54
  if (d.template !== 'moderne') {
    if (logo) { try { pdf.addImage(logo, 'PNG', cx - 14, top, 28, 28) } catch { /* logo optional */ } } else y = 36
    pdf.setTextColor(ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11)
    pdf.text(d.header, cx, y, { align: 'center', charSpace: 1.2 })
    y += 16
  } else y = 46
  pdf.setFont(head, 'bold'); pdf.setFontSize(serif ? 32 : 30); pdf.setTextColor(main)
  pdf.text(pdf.splitTextToSize(d.title, textW) as string[], cx, y, { align: 'center' })
  y += 14
  pdf.setFont(head, 'normal'); pdf.setFontSize(13); pdf.setTextColor(muted); pdf.text(d.intro, cx, y, { align: 'center', maxWidth: textW })
  y += 16
  pdf.setFont('times', 'bolditalic'); pdf.setFontSize(30); pdf.setTextColor(serif ? main : ink)
  pdf.text(c.studentName || '—', cx, y, { align: 'center', maxWidth: textW })
  pdf.setDrawColor(tint(main, 0.6)); pdf.setLineWidth(0.4); pdf.line(cx - 70, y + 4, cx + 70, y + 4)
  y += 16
  pdf.setFont(head, 'normal'); pdf.setFontSize(13); pdf.setTextColor(muted)
  pdf.text(d.body, cx, y, { align: 'center', maxWidth: textW })
  y += 12
  pdf.setFont(head, 'bold'); pdf.setFontSize(19); pdf.setTextColor(ink)
  const ft = pdf.splitTextToSize(c.formationTitle, textW) as string[]
  pdf.text(ft, cx, y, { align: 'center' })
  y += 8 * ft.length + 10
  pdf.setFont(head, 'normal'); pdf.setFontSize(12); pdf.setTextColor(muted)
  pdf.text(`Délivré le ${dateLong(c.issuedAt || Date.now())}`, cx, y, { align: 'center' })

  // ----- signature (left of the text block) and QR code (right) -----
  const sy = 172, sx = d.template === 'moderne' ? 92 : 40
  if (sign.signature.startsWith('data:image/')) { try { pdf.addImage(sign.signature, sign.signature.includes('png') ? 'PNG' : 'JPEG', sx, sy - 22, 50, 18) } catch { /* bad image */ } }
  pdf.setDrawColor(ink); pdf.setLineWidth(0.3); pdf.line(sx, sy, sx + 60, sy)
  pdf.setTextColor(ink); pdf.setFont(head, 'bold'); pdf.setFontSize(11); pdf.text(sign.signatoryName || 'Genius Agency HT', sx, sy + 6)
  pdf.setFont(head, 'normal'); pdf.setFontSize(10); pdf.setTextColor(muted); pdf.text(sign.signatoryTitle || 'Signature autorisée', sx, sy + 11)
  pdf.setFontSize(9); pdf.setTextColor(muted)
  if (d.showQr) {
    const qr = await QRCode.toDataURL(verifyUrl(c.code), { margin: 0, width: 300, errorCorrectionLevel: 'M' })
    pdf.addImage(qr, 'PNG', W - 70, sy - 30, 30, 30)
    pdf.text(`N° ${c.code}`, W - 55, sy + 5, { align: 'center' })
    pdf.text('Vérifier : geniusagency.net/certificat', W - 55, sy + 10, { align: 'center' })
  } else {
    pdf.text(`N° ${c.code}`, W - 40, sy + 5, { align: 'right' })
    pdf.text('Vérifier : geniusagency.net/certificat', W - 40, sy + 10, { align: 'right' })
  }
  if (mode === 'url') return URL.createObjectURL(pdf.output('blob'))
  pdf.save(`certificat-${c.code}.pdf`)
  return ''
}
