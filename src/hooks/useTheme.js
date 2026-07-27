import { useState, useEffect, useCallback } from 'react'

const STORAGE_KEY = 'wall-calendar-theme-override'
const SUN_CACHE_KEY = 'wall-calendar-sun-times'

function timeOfDayTheme(date) {
  const h = date.getHours()
  return (h < 7 || h >= 19) ? 'dark' : 'light'
}

function todayKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

/**
 * Light/dark theme: automatic by real sunrise/sunset at the configured
 * weather location (falls back to a fixed 7pm-7am window if no location is
 * set yet, or the fetch fails) unless the user has manually toggled it, in
 * which case that choice sticks for this device (localStorage) until
 * toggled again.
 */
export function useTheme(lat, lon) {
  const [override, setOverride] = useState(() => localStorage.getItem(STORAGE_KEY) || null)
  const [now, setNow] = useState(new Date())
  const [sun, setSun] = useState(() => {
    // Seed from yesterday's cached fetch so there's no flash-to-wrong-theme
    // on reload while today's fetch is in flight.
    try {
      const cached = JSON.parse(localStorage.getItem(SUN_CACHE_KEY) || 'null')
      return cached?.dateKey === todayKey(new Date()) ? cached : null
    } catch {
      return null
    }
  })

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!lat || !lon) return
    // Re-fetches once a day (on mount and whenever the calendar rolls past
    // midnight, caught by the todayKey check below).
    const key = todayKey(now)
    if (sun?.dateKey === key) return
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=sunrise,sunset&timezone=auto&forecast_days=1`
    fetch(url)
      .then(r => r.json())
      .then(data => {
        const d = data.daily
        if (!d?.sunrise?.[0] || !d?.sunset?.[0]) return
        const next = { dateKey: key, sunrise: d.sunrise[0], sunset: d.sunset[0] }
        setSun(next)
        localStorage.setItem(SUN_CACHE_KEY, JSON.stringify(next))
      })
      .catch(() => {})
  }, [lat, lon, now, sun])

  const theme = override || (sun
    ? (now < new Date(sun.sunrise) || now >= new Date(sun.sunset) ? 'dark' : 'light')
    : timeOfDayTheme(now))

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const toggle = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem(STORAGE_KEY, next)
    setOverride(next)
  }, [theme])

  return { theme, toggle }
}
