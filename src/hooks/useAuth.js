import { useState, useEffect } from 'react'
import { supabase, SUPABASE_CONFIGURED } from '../lib/supabaseClient'

export function useAuth() {
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    if (!SUPABASE_CONFIGURED) {
      setChecking(false)
      return
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setChecking(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })

    return () => sub.subscription.unsubscribe()
  }, [])

  return {
    session,
    checking,
    // In demo mode there's no auth at all -- the app runs on local mock data.
    needsSignIn: SUPABASE_CONFIGURED && !checking && !session,
  }
}
