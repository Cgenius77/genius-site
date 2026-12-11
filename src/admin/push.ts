// Push notifications on this device for new requests (deposits, withdrawals, payments, recharges,
// reviews, exams, certificates). Standard Web Push: the browser gives a subscription, the server
// (functions/admin-push.js) keeps it and sends a notification at each new request.
import { auth } from '../lib/firebase'
import { isIos, isStandalone } from './pwa'

// Public key (VAPID): public by design, its private half is a server secret.
const VAPID_PUBLIC_KEY = 'BHmwLHoeSQLwjcIAbgF0s2gb7GXUM2kwUglKgotCGXfR_AoGTmf3pD9erhKoutTw3RXAqLaopB3v_Om3dZKGGDk'

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function keyBytes(base64url: string) {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0))
}

const deviceName = () => {
  const ua = navigator.userAgent
  const os = /android/i.test(ua) ? 'Android' : isIos() ? 'iPhone/iPad' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : 'Appareil'
  return `${os}${isStandalone() ? ' (application)' : ' (navigateur)'}`
}

async function call(action: 'subscribe' | 'unsubscribe' | 'test', subscription: PushSubscription) {
  const token = await auth?.currentUser?.getIdToken()
  if (!token) throw new Error('auth')
  const r = await fetch(`/api/adminpush/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ subscription: subscription.toJSON(), device: deviceName() }),
  })
  const body = await r.json().catch(() => ({})) as { ok?: boolean; error?: string }
  if (!r.ok) throw new Error(body.error || `http-${r.status}`)
  return body
}

const registration = async () => (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.ready

export async function pushState(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const sub = await (await registration()).pushManager.getSubscription()
  if (!sub || Notification.permission !== 'granted') return 'off'
  // Keeps the server's copy up to date (the browser may renew the subscription).
  call('subscribe', sub).catch(() => {})
  return 'on'
}

export async function enablePush(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const reg = await registration()
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) })
  await call('subscribe', sub)
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const sub = supported() ? await (await registration()).pushManager.getSubscription() : null
  if (sub) { await call('unsubscribe', sub).catch(() => {}); await sub.unsubscribe().catch(() => {}) }
  return 'off'
}

export async function testPush() {
  const sub = await (await registration()).pushManager.getSubscription()
  if (!sub) throw new Error('not-subscribed')
  const r = await call('test', sub)
  if (!r.ok) throw new Error('send')
}
