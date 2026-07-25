import { useState, useEffect } from 'react'
import { supabase, HOUSEHOLD_ID, SUPABASE_CONFIGURED } from '../lib/supabaseClient'
import { useDragScroll } from '../hooks/useDragScroll'

export default function SharePanel({ onClose }) {
  const scrollRef = useDragScroll('y')
  const [members, setMembers] = useState([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('edit')
  const [status, setStatus] = useState(null)

  useEffect(() => {
    if (!SUPABASE_CONFIGURED) return
    supabase
      .from('household_members')
      .select('user_id, role, invited_at')
      .eq('household_id', HOUSEHOLD_ID)
      .then(({ data }) => setMembers(data || []))
  }, [])

  async function invite() {
    const address = email.trim()
    if (!address) return

    if (!SUPABASE_CONFIGURED) {
      setStatus('Connect Supabase first — invites need a real project.')
      return
    }

    // Uses the invite Edge Function (see supabase/functions/invite-member).
    // Inviting requires the service role key, which must never ship in the
    // frontend bundle, so the actual auth.admin call happens server-side.
    const { error } = await supabase.functions.invoke('invite-member', {
      body: { household_id: HOUSEHOLD_ID, email: address, role },
    })

    if (error) {
      setStatus(`Couldn't send the invite: ${error.message}`)
    } else {
      setStatus(`Invite sent to ${address}`)
      setEmail('')
    }
  }

  return (
    <div className="side-panel-backdrop" onClick={onClose}>
      <div className="side-panel drag-scroll" ref={scrollRef} onClick={e => e.stopPropagation()}>
        <div className="side-panel-header">
          <h2 className="side-panel-title">Share access</h2>
          <button className="btn" onClick={onClose}>Close</button>
        </div>

        <div className="list-block">
          <div className="list-block-title">Invite someone</div>
          <input
            className="field"
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <label className="field-label">They can</label>
          <select className="field" value={role} onChange={e => setRole(e.target.value)}>
            <option value="edit">View and edit</option>
            <option value="view">View only</option>
            <option value="admin">Manage everything</option>
          </select>
          <button className="btn primary" onClick={invite}>Send invite</button>
          {status && <p className="field-label" style={{ marginTop: 10 }}>{status}</p>}
        </div>

        <div className="list-block">
          <div className="list-block-title">Who has access</div>
          {members.length === 0 && <div className="week-col-empty">Nobody else yet</div>}
          {members.map(m => (
            <div key={m.user_id} className="task-row">
              <span className="task-title">{m.user_id.slice(0, 8)}…</span>
              <span className="task-person">{m.role}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
