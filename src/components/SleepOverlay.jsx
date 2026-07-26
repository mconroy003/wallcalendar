import { useState, useEffect } from 'react'

export default function SleepOverlay() {
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="sleep-overlay">
      <div className="sleep-clock">
        {now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })}
      </div>
      <div className="sleep-date">
        {now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
      </div>
      <div className="sleep-hint">Tap to wake</div>
    </div>
  )
}
