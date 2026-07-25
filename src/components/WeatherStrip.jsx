import { useState, useEffect } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const CODE_LABELS = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy',
  45: 'Fog', 48: 'Fog', 51: 'Drizzle', 61: 'Rain', 63: 'Rain',
  65: 'Heavy rain', 71: 'Snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Showers', 95: 'Storms',
}

export default function WeatherStrip({ lat, lon }) {
  const scrollRef = useDragScroll('x')
  const [days, setDays] = useState([])

  useEffect(() => {
    if (!lat || !lon) return
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=weathercode,temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&forecast_days=5`
    fetch(url)
      .then(r => r.json())
      .then(data => {
        const d = data.daily
        if (!d) return
        setDays(d.time.map((date, i) => ({
          date,
          code: d.weathercode[i],
          hi: Math.round(d.temperature_2m_max[i]),
          lo: Math.round(d.temperature_2m_min[i]),
        })))
      })
      .catch(() => {})
  }, [lat, lon])

  if (!days.length) return null

  return (
    <div className="weather-strip drag-scroll" ref={scrollRef}>
      {days.map(d => (
        <div key={d.date} className="weather-day">
          <span className="weather-dow">
            {new Date(d.date + 'T00:00').toLocaleDateString([], { weekday: 'short' })}
          </span>
          <span className="weather-cond">{CODE_LABELS[d.code] || '--'}</span>
          <span className="weather-temps">{d.hi}° / {d.lo}°</span>
        </div>
      ))}
    </div>
  )
}
