import { useState, useEffect } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const CODE_LABELS = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy',
  45: 'Fog', 48: 'Fog', 51: 'Drizzle', 61: 'Rain', 63: 'Rain',
  65: 'Heavy rain', 71: 'Snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Showers', 95: 'Storms',
}

export default function WeatherView({ lat, lon }) {
  const scrollRef = useDragScroll('y')
  const [days, setDays] = useState([])

  useEffect(() => {
    if (!lat || !lon) return
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&forecast_days=5`
    fetch(url)
      .then(r => r.json())
      .then(data => {
        const d = data.daily
        if (!d) return
        setDays(d.time.map((date, i) => ({
          date,
          code: d.weather_code[i],
          hi: Math.round(d.temperature_2m_max[i]),
          lo: Math.round(d.temperature_2m_min[i]),
        })))
      })
      .catch(() => {})
  }, [lat, lon])

  return (
    <div className="main-view drag-scroll" ref={scrollRef}>
      <div className="main-view-title">5-Day Forecast</div>
      {days.length === 0 ? (
        <div className="week-col-empty">
          {lat && lon ? 'Loading forecast…' : 'Set a weather location in Settings to see the forecast'}
        </div>
      ) : (
        <div className="card-list">
          {days.map((d, i) => (
            <div key={d.date} className="card-row weather-row">
              <div className="weather-row-day">
                {i === 0 ? 'Today' : new Date(d.date + 'T00:00').toLocaleDateString([], { weekday: 'long' })}
              </div>
              <div className="weather-row-cond">{CODE_LABELS[d.code] || '--'}</div>
              <div className="weather-row-temps">
                <span className="weather-hi">{d.hi}°</span>
                <span className="weather-lo">{d.lo}°</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
