import { useState, useEffect, useCallback } from 'react'
import { supabase, HOUSEHOLD_ID, SUPABASE_CONFIGURED } from '../lib/supabaseClient'

const LOCAL_KEY = 'wall-calendar-settings'

const DEFAULTS = {
  sleep_start: null,
  sleep_end: null,
  parental_pin_hash: null,
  weather_lat: 41.8461,
  weather_lon: -88.3084,
  chores_enabled: true,
}

// Lightweight hash so the PIN isn't sitting in the DB as plaintext.
// This is deterrence for kids poking at the screen, not real security --
// anyone with database access can brute force a 4-digit space instantly.
export async function hashPin(pin) {
  const data = new TextEncoder().encode(`wall-calendar:${pin}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

export function useSettings() {
  const [settings, setSettings] = useState(DEFAULTS)
  const [loaded, setLoaded] = useState(false)
  const demoMode = !SUPABASE_CONFIGURED

  const load = useCallback(async (attempt = 1) => {
    if (demoMode) {
      const raw = localStorage.getItem(LOCAL_KEY)
      setSettings(raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS)
      setLoaded(true)
      return
    }
    const { data, error } = await supabase
      .from('settings')
      .select('*')
      .eq('household_id', HOUSEHOLD_ID)
      .maybeSingle()
    // A transient failure here (flaky cellular at cold start, etc.) reads
    // as "no settings row yet" and silently falls back to DEFAULTS --
    // chores_enabled defaults true, so a household that turned Chores off
    // would see it flash back on until something forced a fresh load.
    // Retry the fetch itself before accepting that.
    if (error && attempt < 5) {
      setTimeout(() => load(attempt + 1), Math.min(2000 * attempt, 10000))
      return
    }
    setSettings({ ...DEFAULTS, ...(data || {}) })
    setLoaded(true)
  }, [demoMode])

  useEffect(() => {
    load()
    if (demoMode) return
    const channel = supabase
      .channel('settings-changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'settings', filter: `household_id=eq.${HOUSEHOLD_ID}` },
        load)
      .subscribe()

    // Same cold-boot safety net as useCalendarData: recover fast when the
    // browser regains connectivity, since the initial load can lose the
    // race against network/NTP readiness right after a power-loss reboot.
    const onOnline = () => load()
    window.addEventListener('online', onOnline)

    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('online', onOnline)
    }
  }, [demoMode, load])

  const save = useCallback(async (patch) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    if (demoMode) {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
      return
    }
    await supabase.from('settings').upsert({
      household_id: HOUSEHOLD_ID,
      sleep_start: next.sleep_start,
      sleep_end: next.sleep_end,
      parental_pin_hash: next.parental_pin_hash,
      weather_lat: next.weather_lat,
      weather_lon: next.weather_lon,
      chores_enabled: next.chores_enabled,
      updated_at: new Date().toISOString(),
    })
  }, [demoMode, settings])

  return { settings, save, loaded }
}
