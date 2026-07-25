import { useState } from 'react'
import { supabase } from '../lib/supabaseClient'

/**
 * Sign-in for both the wall display and the phone.
 *
 * Supabase persists the session in localStorage and refreshes it in the
 * background, so the kiosk only needs this once -- after the first sign-in
 * the Pi stays logged in across reboots. Don't "helpfully" add a sign-out
 * button to the wall UI; a family member tapping it would take the whole
 * display down until someone typed a password on a wall panel.
 */
export default function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!email.trim() || !password) return
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) setError(error.message)
    setBusy(false)
  }

  return (
    <div className="signin-screen">
      <div className="signin-card">
        <h1 className="signin-title">Wall calendar</h1>
        <p className="field-label">Sign in once — this screen stays logged in.</p>

        <label className="field-label" htmlFor="signin-email">Email</label>
        <input
          id="signin-email"
          className="field"
          type="email"
          autoComplete="username"
          value={email}
          onChange={e => setEmail(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && submit()}
        />

        <label className="field-label" htmlFor="signin-password">Password</label>
        <input
          id="signin-password"
          className="field"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && submit()}
        />

        {error && <p className="signin-error">{error}</p>}

        <button className="btn primary" style={{ width: '100%' }} onClick={submit} disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </div>
    </div>
  )
}
