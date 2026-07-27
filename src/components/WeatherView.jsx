import { useState, useEffect } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const CODE_LABELS = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy',
  45: 'Fog', 48: 'Fog', 51: 'Drizzle', 61: 'Rain', 63: 'Rain',
  65: 'Heavy rain', 71: 'Snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Showers', 95: 'Storms',
}

// Representative hours for the expanded per-day strip -- every 3 hours
// covers the shape of the day without listing all 24.
const STRIP_HOURS = [6, 9, 12, 15, 18, 21]

function hourLabel(hour) {
  if (hour === 0) return '12a'
  if (hour === 12) return '12p'
  return hour < 12 ? `${hour}a` : `${hour - 12}p`
}

function formatClock(iso) {
  if (!iso) return '--'
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
}

export default function WeatherView({ lat, lon }) {
  const scrollRef = useDragScroll('y')
  const [days, setDays] = useState([])
  const [expanded, setExpanded] = useState(null)

  useEffect(() => {
    if (!lat || !lon) return
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max` +
      `&hourly=temperature_2m,weather_code,precipitation_probability` +
      `&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=5`
    fetch(url)
      .then(r => r.json())
      .then(data => {
        const d = data.daily
        const h = data.hourly
        if (!d) return
        setDays(d.time.map((date, i) => ({
          date,
          code: d.weather_code[i],
          hi: Math.round(d.temperature_2m_max[i]),
          lo: Math.round(d.temperature_2m_min[i]),
          sunrise: d.sunrise?.[i],
          sunset: d.sunset?.[i],
          precipChance: d.precipitation_probability_max?.[i],
          precipSum: d.precipitation_sum?.[i],
          windMax: d.wind_speed_10m_max?.[i] != null ? Math.round(d.wind_speed_10m_max[i]) : null,
          uvMax: d.uv_index_max?.[i] != null ? Math.round(d.uv_index_max[i]) : null,
          hourly: h
            ? h.time
              .map((t, j) => ({ time: t, temp: Math.round(h.temperature_2m[j]), code: h.weather_code[j] }))
              .filter(entry => entry.time.startsWith(date) && STRIP_HOURS.includes(new Date(entry.time).getHours()))
            : [],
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
          {days.map((d, i) => {
            const isOpen = expanded === d.date
            return (
              <div key={d.date} className="weather-card">
                <div
                  className={`card-row weather-row weather-row-clickable${isOpen ? ' open' : ''}`}
                  onClick={() => setExpanded(isOpen ? null : d.date)}
                >
                  <div className="weather-row-day">
                    {i === 0 ? 'Today' : new Date(d.date + 'T00:00').toLocaleDateString([], { weekday: 'long' })}
                  </div>
                  <div className="weather-row-cond">{CODE_LABELS[d.code] || '--'}</div>
                  <div className="weather-row-temps">
                    <span className="weather-hi">{d.hi}°</span>
                    <span className="weather-lo">{d.lo}°</span>
                  </div>
                  <svg
                    className={`weather-row-chevron${isOpen ? ' open' : ''}`}
                    width="14" height="14" viewBox="0 0 24 24" fill="none"
                  >
                    <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                {isOpen && (
                  <div className="weather-detail">
                    <div className="weather-detail-stats">
                      <div className="weather-detail-stat">
                        <span className="weather-detail-label">Precip</span>
                        <span className="weather-detail-value">
                          {d.precipChance != null ? `${d.precipChance}%` : '--'}
                          {d.precipSum ? ` (${d.precipSum}")` : ''}
                        </span>
                      </div>
                      <div className="weather-detail-stat">
                        <span className="weather-detail-label">Wind</span>
                        <span className="weather-detail-value">{d.windMax != null ? `${d.windMax} mph` : '--'}</span>
                      </div>
                      <div className="weather-detail-stat">
                        <span className="weather-detail-label">UV Index</span>
                        <span className="weather-detail-value">{d.uvMax != null ? d.uvMax : '--'}</span>
                      </div>
                      <div className="weather-detail-stat">
                        <span className="weather-detail-label">Sunrise</span>
                        <span className="weather-detail-value">{formatClock(d.sunrise)}</span>
                      </div>
                      <div className="weather-detail-stat">
                        <span className="weather-detail-label">Sunset</span>
                        <span className="weather-detail-value">{formatClock(d.sunset)}</span>
                      </div>
                    </div>
                    {d.hourly.length > 0 && (
                      <div className="weather-detail-hourly">
                        {d.hourly.map(hr => (
                          <div key={hr.time} className="weather-hour-chip">
                            <span className="weather-hour-time">{hourLabel(new Date(hr.time).getHours())}</span>
                            <span className="weather-hour-temp">{hr.temp}°</span>
                            <span className="weather-hour-cond">{CODE_LABELS[hr.code] || '--'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
