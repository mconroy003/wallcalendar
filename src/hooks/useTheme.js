import { useState, useEffect, useCallback } from 'react'

const STORAGE_KEY = 'wall-calendar-theme-override'

function timeOfDayTheme(date) {
  const h = date.getHours()
  return (h < 7 || h >= 19) ? 'dark' : 'light'
}

/**
 * Light/dark theme: automatic by time of day (dark 7pm-7am) unless the
 * user has manually toggled it, in which case that choice sticks for this
 * device (localStorage) until toggled again.
 */
export function useTheme() {
  const [override, setOverride] = useState(() => localStorage.getItem(STORAGE_KEY) || null)
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  const theme = override || timeOfDayTheme(now)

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
