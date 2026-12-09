// Admin image processing, all in the browser: checks, import from a link, crop, WebP compression.
// Nothing leaves the computer before the admin clicks "Enregistrer".

export const MAX_INPUT_BYTES = 5 * 1024 * 1024        // refused above 5 MB (before compression)
export const FULL_BUDGET = 200_000                    // target size of the published image
export const THUMB_BUDGET = 40_000                    // small preview used in lists
const MAX_SOURCE_SIDE = 12_000                        // refuse absurd dimensions (memory)

export type ImageErrorCode = 'too-big' | 'bad-type' | 'decode' | 'url-invalid' | 'url-blocked' | 'encode'
export class ImageError extends Error { constructor(public code: ImageErrorCode) { super(code) } }

export const imageErrorText: Record<ImageErrorCode, string> = {
  'too-big': 'Fichier trop lourd : 5 Mo au maximum.',
  'bad-type': 'Format refusé. Formats acceptés : JPG, PNG, WebP ou GIF.',
  decode: 'Ce fichier n’est pas une image valide.',
  'url-invalid': 'Lien refusé : il doit commencer par https:// et pointer vers un site public.',
  'url-blocked': 'Ce site ne permet pas l’import direct de ses images. Enregistrez l’image sur votre appareil, puis importez le fichier.',
  encode: 'Impossible de compresser cette image. Essayez une autre image.',
}

// Allowed formats: the extension, the declared type AND the first bytes of the file must agree.
const KINDS = { jpeg: ['jpg', 'jpeg'], png: ['png'], webp: ['webp'], gif: ['gif'] } as const
type Kind = keyof typeof KINDS
const MIME: Record<string, Kind> = { 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/pjpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
export const ACCEPT = '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif'

async function sniff(blob: Blob): Promise<Kind | null> {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to))
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a) return 'png'
  if (ascii(0, 4) === 'GIF8') return 'gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  return null
}

export async function checkFile(file: File): Promise<Blob> {
  if (!file.size || file.size > MAX_INPUT_BYTES) throw new ImageError('too-big')
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : ''
  const declared = file.type ? MIME[file.type.toLowerCase()] : undefined
  if (file.type && !declared) throw new ImageError('bad-type')
  const real = await sniff(file)
  if (!real) throw new ImageError('bad-type')
  if (declared && declared !== real) throw new ImageError('bad-type')
  if (ext && !(KINDS[real] as readonly string[]).includes(ext)) throw new ImageError('bad-type')
  return file
}

// Import from a link: HTTPS only, public host names only, no cookies sent, no referrer, size and
// format checked like a file. The image is copied (compressed) into the library: the site never
// loads anything from the other website.
export function checkUrl(raw: string): URL {
  let url: URL
  try { url = new URL(raw.trim()) } catch { throw new ImageError('url-invalid') }
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || url.username || url.password || raw.length > 500) throw new ImageError('url-invalid')
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')
    || /^[\d.]+$/.test(host) || host.startsWith('[')) throw new ImageError('url-invalid')
  return url
}

export async function fetchImageUrl(raw: string): Promise<{ blob: Blob; url: string }> {
  const url = checkUrl(raw)
  let res: Response
  try { res = await fetch(url.href, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }) }
  catch { throw new ImageError('url-blocked') }
  if (!res.ok || (res.url && !res.url.startsWith('https://'))) throw new ImageError('url-blocked')
  const length = Number(res.headers.get('content-length') ?? 0)
  if (length > MAX_INPUT_BYTES) throw new ImageError('too-big')
  const blob = await res.blob()
  if (!blob.size || blob.size > MAX_INPUT_BYTES) throw new ImageError('too-big')
  if (!(await sniff(blob))) throw new ImageError('bad-type')
  return { blob, url: url.href }
}

export async function decode(blob: Blob): Promise<ImageBitmap> {
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(blob) } catch { throw new ImageError('decode') }
  if (!bitmap.width || !bitmap.height || bitmap.width > MAX_SOURCE_SIDE || bitmap.height > MAX_SOURCE_SIDE) { bitmap.close(); throw new ImageError('too-big') }
  return bitmap
}

export const dataUrlToBlob = async (src: string) => (await fetch(src)).blob()

export type Crop = { x: number; y: number; w: number; h: number }
export type Encoded = { src: string; width: number; height: number; bytes: number }
export const dataUrlBytes = (src: string) => Math.floor((src.length - src.indexOf(',') - 1) * 3 / 4)

function draw(bitmap: ImageBitmap, crop: Crop, width: number, height: number, background: string | null) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height) }
  ctx.drawImage(bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height)
  return canvas
}

// WebP (JPEG on old browsers without WebP encoding), quality then size lowered step by step until
// the image fits the budget.
export function encode(bitmap: ImageBitmap, crop: Crop, maxSide: number, budget: number): Encoded {
  let scale = Math.min(1, maxSide / Math.max(crop.w, crop.h))
  for (let attempt = 0; attempt < 12; attempt++) {
    const width = Math.max(1, Math.round(crop.w * scale)), height = Math.max(1, Math.round(crop.h * scale))
    for (const quality of [0.82, 0.74, 0.66, 0.6]) {
      let src = draw(bitmap, crop, width, height, null).toDataURL('image/webp', quality)
      if (!src.startsWith('data:image/webp')) src = draw(bitmap, crop, width, height, '#ffffff').toDataURL('image/jpeg', quality)
      const bytes = dataUrlBytes(src)
      if (bytes <= budget) return { src, width, height, bytes }
    }
    scale *= 0.82
    if (Math.max(crop.w, crop.h) * scale < 160) break
  }
  throw new ImageError('encode')
}

export const fullCrop = (bitmap: ImageBitmap): Crop => ({ x: 0, y: 0, w: bitmap.width, h: bitmap.height })
export function centerCrop(bitmap: ImageBitmap, aspect: number): Crop {
  const { width: W, height: H } = bitmap
  const w = W / H > aspect ? H * aspect : W, h = w / aspect
  return { x: (W - w) / 2, y: (H - h) / 2, w, h }
}

// Published image + small preview, from a bitmap and a crop.
export function encodeMedia(bitmap: ImageBitmap, crop: Crop) {
  const full = encode(bitmap, crop, 1600, FULL_BUDGET)
  const thumb = encode(bitmap, crop, 360, THUMB_BUDGET)
  return { full, thumb }
}

// Derived versions for the existing service / formation displays.
export async function derive(src: string, kind: 'service-thumb' | 'formation-thumb') {
  const bitmap = await decode(await dataUrlToBlob(src))
  try {
    return kind === 'service-thumb'
      ? encode(bitmap, centerCrop(bitmap, 1), 240, 42_000).src
      : encode(bitmap, fullCrop(bitmap), 520, 60_000).src
  } finally { bitmap.close() }
}
