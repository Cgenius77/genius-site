// Client-side image compression (shared by the public site and the admin site).
// Firestore documents are limited to 1 MiB, so images are resized and re-encoded as JPEG data URLs.
const THUMB = { max: 520, quality: 0.78 }
const FULL = { max: 1600, quality: 0.82, budget: 850_000 } // data URL length budget

export async function encodeImage(file: File, max: number, quality: number, background = '#ffffff') {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background // transparent PNGs get a solid background instead of black in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', quality)
}

// Large version under the Firestore budget (lower size/quality step by step if needed).
export async function compressLarge(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('not-an-image')
  let max = FULL.max
  let quality = FULL.quality
  let image = await encodeImage(file, max, quality)
  while (image.length > FULL.budget && max > 600) {
    max = Math.round(max * 0.8); quality = Math.max(0.6, quality - 0.05)
    image = await encodeImage(file, max, quality)
  }
  if (image.length > FULL.budget) throw new Error('too-large')
  return image
}

export async function prepareImage(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('not-an-image')
  return { thumb: await encodeImage(file, THUMB.max, THUMB.quality), image: await compressLarge(file) }
}
