import { useState } from 'react'
import { Copy } from 'lucide-react'

// Agent code of a payment method (e.g. NatCash agent: the customer makes a cash-out on this agent).
export function AgentCodeRow({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  if (!code) return null
  const copy = async () => { try { await navigator.clipboard.writeText(code); setCopied(true) } catch { setCopied(false) } }
  return <div className="pay-box-row"><span>Code agent</span>
    <span className="pay-account"><code>{code}</code><button type="button" className="chip" onClick={copy}><Copy size={14} aria-hidden="true" />{copied ? 'Copié' : 'Copier'}</button></span></div>
}
