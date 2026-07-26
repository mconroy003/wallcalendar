import { useState, useEffect } from 'react'

const CODE_LABELS = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy',
  45: 'Fog', 48: 'Fog', 51: 'Drizzle', 61: 'Rain', 63: 'Rain',
  65: 'Heavy rain', 71: 'Snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Showers', 95: 'Storms',
}

/**
 * Compact "right now" weather pill for the header -- current temperature
 * and condition plus today's forecast high/low, replacing the old 5-day
 * strip to match the new design. Same Open-Meteo endpoint (no API key)
 * as before, just current+daily instead of a multi-day forecast.
 */
export default function WeatherPill({ lat, lon }) {
  const [weather, setWeather] = useState(null)

  useEffect(() => {
    if (!lat || !lon) return
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min` +
      `&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`
    fetch(url)
      .then(r => r.json())
      .then(data => {
        if (!data.current || !data.daily) return
        setWeather({
          temp: Math.round(data.current.temperature_2m),
          code: data.current.weather_code,
          hi: Math.round(data.daily.temperature_2m_max[0]),
          lo: Math.round(data.daily.temperature_2m_min[0]),
        })
      })
      .catch(() => {})
  }, [lat, lon])

  if (!weather) return null

  return (
    <div className="weather-pill">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <circle cx="10" cy="10" r="5" fill="#F0B429" />
        <path d="M4 15a6 6 0 0 1 11.5-2.4A5 5 0 0 1 19 22H7a5 5 0 0 1-3-9z" fill="#D9CDB6" />
      </svg>
      <span className="weather-pill-temp">{weather.temp}°</span>
      <span className="weather-pill-cond">
        {CODE_LABELS[weather.code] || '--'} · H:{weather.hi}° L:{weather.lo}°
      </span>
    </div>
  )
}
