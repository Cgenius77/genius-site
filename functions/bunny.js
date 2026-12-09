// Bunny Stream video hosting (Genius Agency Academy, phase 07).
//
// The Bunny keys never leave the server (Google Secret Manager). The browser only receives:
//   - for the ADMIN: a time-limited upload signature for ONE video (TUS upload straight to Bunny),
//     plus video status / list / delete through this server;
//   - for a STUDENT: a short-lived signed player link, given only after the server checked that the
//     student is enrolled (and not suspended) in the formation that contains the lesson.
//
// Routes (through Firebase Hosting, POST, Firebase ID token in "Authorization: Bearer …"):
//   /api/bunny/play                {formationId, lessonId}       signed-in student or admin
//   /api/bunny/admin/upload        {title}                       admin: creates the video, returns the TUS signature
//   /api/bunny/admin/status        {videoId}                     admin
//   /api/bunny/admin/list          {page}                        admin (100 per page) + storage used
//   /api/bunny/admin/preview       {videoId}                     admin: signed player link
//   /api/bunny/admin/delete        {videoId}                     admin, refused while a lesson uses the video
import { createHash } from 'node:crypto'

const API = 'https://video.bunnycdn.com'
export const TUS_ENDPOINT = `${API}/tusupload`
const PLAYER = 'https://player.mediadelivery.net/embed'
export const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/
export const PLAY_TTL = 2 * 3600          // a student's player link works 2 hours
export const UPLOAD_TTL = 6 * 3600        // slow connections: an upload may take a while (Bunny advises >= 1 h)
export const STATUS = { 0: 'created', 1: 'uploaded', 2: 'processing', 3: 'transcoding', 4: 'finished', 5: 'error', 6: 'upload-failed', 7: 'processing', 8: 'processing' }

const sha256 = s => createHash('sha256').update(s).digest('hex')
// Bunny formulas (docs: TUS resumable uploads / embed view token authentication).
export const uploadSignature = (libraryId, apiKey, expires, videoId) => sha256(`${libraryId}${apiKey}${expires}${videoId}`)
export const playerUrl = (libraryId, tokenKey, videoId, expires) =>
  `${PLAYER}/${libraryId}/${videoId}?token=${sha256(`${tokenKey}${videoId}${expires}`)}&expires=${expires}&autoplay=false&preload=true&responsive=true`

const summary = v => ({
  videoId: v.guid, title: String(v.title ?? '').slice(0, 200), status: STATUS[v.status] ?? 'unknown',
  progress: Number(v.encodeProgress ?? 0), length: Number(v.length ?? 0), size: Number(v.storageSize ?? 0),
  resolutions: String(v.availableResolutions ?? ''), created: v.dateUploaded ?? null,
})

export function bunnyClient({ libraryId, apiKey, fetchImpl = fetch }) {
  const call = async (method, path, body) => {
    const r = await fetchImpl(`${API}/library/${libraryId}${path}`, {
      method, headers: { AccessKey: apiKey, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await r.json().catch(() => ({}))
    if (r.status === 404) return null
    if (!r.ok) throw Object.assign(new Error('bunny-api'), { status: r.status })
    return data
  }
  return {
    create: title => call('POST', '/videos', { title }),
    get: id => call('GET', `/videos/${id}`),
    list: page => call('GET', `/videos?page=${page}&itemsPerPage=100&orderBy=date`),
    remove: id => call('DELETE', `/videos/${id}`),
  }
}

export function makeBunnyHandler({ db, FieldValue, verifyIdToken, config, client, now = () => Date.now() }) {
  const configured = Boolean(config.libraryId && config.apiKey && config.tokenKey)
  const seconds = () => Math.floor(now() / 1000)
  const isAdmin = async uid => (await db.doc(`admins/${uid}`).get()).exists
  const log = (uid, action, videoId, extra = {}) => db.collection('adminLogs').add({
    collection: 'bunnyVideos', docId: videoId, action, fields: [], before: null, after: extra,
    actorType: 'admin', actorId: uid, actorRole: 'admin', userId: '', at: FieldValue.serverTimestamp(),
  })

  async function play(uid, body) {
    const { formationId, lessonId } = body
    if (!ID_RE.test(String(formationId ?? '')) || !ID_RE.test(String(lessonId ?? ''))) return [400, { error: 'bad-request' }]
    const lesson = await db.doc(`formationContent/${formationId}/lessons/${lessonId}`).get()
    const videoId = lesson.exists ? String(lesson.get('bunnyVideoId') ?? '') : ''
    if (!GUID_RE.test(videoId)) return [404, { error: 'no-video' }]
    if (!(await isAdmin(uid))) {
      const enr = await db.doc(`enrollments/${uid}_${formationId}`).get()
      if (!enr.exists) return [403, { error: 'not-enrolled' }]
      if ((enr.get('status') ?? 'active') !== 'active') return [403, { error: 'suspended' }]
    }
    const expires = seconds() + PLAY_TTL
    return [200, { url: playerUrl(config.libraryId, config.tokenKey, videoId, expires), expires }]
  }

  async function admin(uid, action, body) {
    if (!(await isAdmin(uid))) return [403, { error: 'not-admin' }]
    const videoId = String(body.videoId ?? '')
    if (['status', 'preview', 'delete'].includes(action) && !GUID_RE.test(videoId)) return [400, { error: 'bad-request' }]
    if (action === 'upload') {
      const title = String(body.title ?? '').trim().slice(0, 200)
      if (!title) return [400, { error: 'bad-request' }]
      const v = await client.create(title)
      if (!v?.guid) return [502, { error: 'bunny-api' }]
      const expires = seconds() + UPLOAD_TTL
      await log(uid, 'create', v.guid, { title })
      return [200, { videoId: v.guid, libraryId: config.libraryId, expires, signature: uploadSignature(config.libraryId, config.apiKey, expires, v.guid), endpoint: TUS_ENDPOINT }]
    }
    if (action === 'status') {
      const v = await client.get(videoId)
      return v ? [200, summary(v)] : [404, { error: 'not-found' }]
    }
    if (action === 'preview') {
      const expires = seconds() + PLAY_TTL
      return [200, { url: playerUrl(config.libraryId, config.tokenKey, videoId, expires), expires }]
    }
    if (action === 'list') {
      const page = Math.max(1, Math.min(1000, Number(body.page) || 1))
      const r = await client.list(page)
      const items = (r?.items ?? []).map(summary)
      return [200, { items, total: Number(r?.totalItems ?? items.length), page, perPage: 100 }]
    }
    if (action === 'delete') {
      // Never delete a video that a lesson still plays: detach it from the lesson first.
      // (checked formation by formation: a collection-group query would need an extra index)
      const formations = await db.collection('formations').select().get()
      const used = []
      for (const f of formations.docs) {
        const q = await db.collection(`formationContent/${f.id}/lessons`).where('bunnyVideoId', '==', videoId).limit(5).get()
        used.push(...q.docs.map(d => String(d.get('title') ?? d.id)))
      }
      if (used.length) return [409, { error: 'in-use', lessons: used.slice(0, 5) }]
      const v = await client.get(videoId)
      await client.remove(videoId)
      await log(uid, 'delete', videoId, { title: String(v?.title ?? '') })
      return [200, { ok: true }]
    }
    return [404, { error: 'unknown-action' }]
  }

  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
    if (!configured) return res.status(503).json({ error: 'bunny-not-configured' })
    const m = String(req.path || req.url || '').match(/\/api\/bunny\/(play|admin\/(upload|status|list|preview|delete))\/?$/)
    if (!m) return res.status(404).json({ error: 'unknown-action' })
    let uid
    try {
      const token = String(req.get?.('authorization') ?? req.headers?.authorization ?? '').replace(/^Bearer\s+/i, '')
      uid = (await verifyIdToken(token)).uid
    } catch { return res.status(401).json({ error: 'auth' }) }
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    try {
      const [code, data] = m[1] === 'play' ? await play(uid, body) : await admin(uid, m[2], body)
      return res.status(code).json(data)
    } catch (e) {
      console.error('bunny', m[1], e?.status ?? '', e?.message)
      return res.status(502).json({ error: 'bunny-api' })
    }
  }
}
