import { useState, useEffect, useRef } from 'react'

function parseTimeString(value) {
  // Postgres `time` comes back as "22:00:00"
  if (!value) return null
  const [h, m] = value.split(':').map(Number)
  return h * 60 + (m || 0)
}

function isWithinSleepWindow(startStr, endStr, now = new Date()) {
  const start = parseTimeString(startStr)
  const end = parseTimeString(endStr)
  if (start === null || end === null) return false
  const minutes = now.getHours() * 60 + now.getMinutes()
  // Handles windows that cross midnight (e.g. 22:00 -> 07:00)
  return start <= end
    ? minutes >= start && minutes < end
    : minutes >= start || minutes < end
}

/**
 * Screen sleep on a schedule, with wake-on-touch.
 *
 * Software dimming only -- this darkens the UI without killing HDMI, so the
 * panel wakes instantly when someone walks up and taps it. For true backlight
 * off (lower power, no glow in a dark kitchen), pair this with the
 * scripts/screen-power.sh cron entries on the Pi.
 */
export function useSleepMode(sleepStart, sleepEnd) {
  const [scheduledAsleep, setScheduledAsleep] = useState(false)
  const [wokenUntil, setWokenUntil] = useState(0)

  useEffect(() => {
    function check() {
      setScheduledAsleep(isWithinSleepWindow(sleepStart, sleepEnd))
    }
    check()
    const id = setInterval(check, 30000)
    return () => clearInterval(id)
  }, [sleepStart, sleepEnd])

  const asleep = scheduledAsleep && Date.now() > wokenUntil
  // Mirrors `asleep` for the pointerdown listener below, which closes over
  // stale state otherwise -- it only needs to know, at the instant of each
  // tap, whether the overlay was actually showing.
  const asleepRef = useRef(asleep)
  asleepRef.current = asleep

  useEffect(() => {
    if (!scheduledAsleep) return
    // Any touch wakes the screen for 2 minutes, then it dims again.
    function wake() {
      if (!asleepRef.current) return // already awake -- a normal tap, not a wake
      setWokenUntil(Date.now() + 2 * 60 * 1000)
      // Setting state above unmounts the overlay before the browser fires
      // the matching click, so that click lands on whatever was underneath
      // (a calendar cell, an add button) and pops its form open. Eat just
      // that one click so waking the screen never counts as a real tap.
      function swallowClick(e) {
        e.stopPropagation()
        e.preventDefault()
        window.removeEventListener('click', swallowClick, true)
      }
      window.addEventListener('click', swallowClick, true)
      setTimeout(() => window.removeEventListener('click', swallowClick, true), 1000)
    }
    window.addEventListener('pointerdown', wake)
    return () => window.removeEventListener('pointerdown', wake)
  }, [scheduledAsleep])

  // Force a re-render when the temporary wake window expires.
  useEffect(() => {
    if (!wokenUntil) return
    const remaining = wokenUntil - Date.now()
    if (remaining <= 0) return
    const id = setTimeout(() => setWokenUntil(0), remaining)
    return () => clearTimeout(id)
  }, [wokenUntil])

  return asleep
}
