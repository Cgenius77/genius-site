// YouTube helpers shared by the payment tutorials, the Guide page, the welcome video and the admin.

// YouTube link (watch, youtu.be, shorts, embed, live) -> video id, or '' if not a YouTube video.
export function youtubeId(url: string) {
  const s = url.trim()
  if (!s) return ''
  try {
    const u = new URL(s)
    const host = u.hostname.replace(/^www\.|^m\./, '')
    let id = ''
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0]
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = u.searchParams.get('v') ?? ''
      const m = /^\/(shorts|embed|live)\/([^/?#]+)/.exec(u.pathname)
      if (!id && m) id = m[2]
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : ''
  } catch { return '' }
}

export const isShort = (url: string) => /\/shorts\//.test(url)
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
