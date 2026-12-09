// Shared by the live tests: removes the automatic notifications (functions/notify.js) that the server
// created for the throwaway test accounts (enrollment, payment, exam, certificate...). Waits a few seconds
// first, because the notification triggers run just after the test writes.
export async function deleteAutoNotifications(owner, uids, waitMs = 8000) {
  const ids = [...new Set(uids.filter(Boolean))]
  if (!ids.length) return 0
  await new Promise(r => setTimeout(r, waitMs))
  const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
  const H = { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }
  let n = 0
  for (let i = 0; i < ids.length; i += 30) {
    const rows = await fetch(`https://firestore.googleapis.com/v1/${P}:runQuery`, { method: 'POST', headers: H, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'notifications' }],
      where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'IN', value: { arrayValue: { values: ids.slice(i, i + 30).map(v => ({ stringValue: v })) } } } } } }) }).then(r => r.json())
    for (const row of rows) if (row.document) { await fetch(`https://firestore.googleapis.com/v1/${row.document.name}`, { method: 'DELETE', headers: H }); n++ }
  }
  return n
}
