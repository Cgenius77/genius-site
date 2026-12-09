// Administration log (Genius Agency Academy, phase 06).
// Every create / update / delete on the sensitive collections is recorded by the SERVER in adminLogs,
// with who made it (admin, student, or the server itself). Clients cannot write adminLogs
// (firestore.rules), so the log cannot be erased or forged from the website.
// Pure functions here; the triggers are declared in index.js.

// Only these fields are copied into the log (no images, no long texts).
const KEEP = {
  enrollments: ['userId', 'formationId', 'formationName', 'orderId', 'status', 'source', 'note', 'grantedBy'],
  orders: ['userId', 'userName', 'kind', 'itemId', 'itemName', 'amount', 'currency', 'method', 'status', 'paidWith', 'rejectReason', 'validatedBy'],
  wallets: ['htg', 'usd', 'lastOrderId', 'lastWithdrawalId', 'updatedBy'],
  formations: ['title', 'published', 'archived', 'price', 'promoPrice', 'currency', 'studentsCount'],
}

const pick = (data, keys) => {
  if (!data) return null
  const out = {}
  for (const k of keys) if (data[k] !== undefined) out[k] = typeof data[k] === 'string' ? data[k].slice(0, 200) : data[k]
  return out
}

// Fields whose value changed (shallow comparison is enough for the kept fields).
const changed = (before, after, keys) => keys.filter(k => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null))

export function logEntry({ collection, docId, before, after, authType, authId }) {
  const keys = KEEP[collection] ?? []
  const action = !before ? 'create' : !after ? 'delete' : 'update'
  const fields = changed(before, after, keys)
  // Updates that touch none of the tracked fields (e.g. only a timestamp) are not logged.
  if (action === 'update' && fields.length === 0) return null
  return {
    collection, docId, action, fields,
    before: pick(before, fields.length && action === 'update' ? fields : keys),
    after: pick(after, fields.length && action === 'update' ? fields : keys),
    // authType: 'service_account' (server), 'api_key' / 'unauthenticated', or 'system'; authId = uid for users.
    actorType: authType ?? 'unknown', actorId: authId ?? '',
    userId: String(after?.userId ?? before?.userId ?? (collection === 'wallets' ? docId : '')),
  }
}

export const AUDITED = Object.keys(KEEP)
