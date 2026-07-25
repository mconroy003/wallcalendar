import { useState } from 'react'

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

function pad(n) { return String(n).padStart(2, '0') }

function format(date) {
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())}/${date.getFullYear()}`
}

function buildMatrix(year, month) {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(year, month, 1 - offset)
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
}

/**
 * value/onChange use a plain Date (time-of-day ignored). Displays as
 * MM/DD/YYYY regardless of OS locale, since native <input type="date">
 * renders format based on system locale and, on this Chromium kiosk, isn't
 * touch-scrollable at all -- this is a full custom replacement, not a
 * styled wrapper around the native control.
 */
export default function DatePicker({ value, onChange, disabled }) {
  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(value.getFullYear())
  const [viewMonth, setViewMonth] = useState(value.getMonth())

  function pick(day) {
    onChange(day)
    setOpen(false)
  }

  function nav(delta) {
    let m = viewMonth + delta, y = viewYear
    if (m < 0) { m = 11; y -= 1 }
    if (m > 11) { m = 0; y += 1 }
    setViewMonth(m); setViewYear(y)
  }

  const cells = buildMatrix(viewYear, viewMonth)

  return (
    <div className="picker-wrap">
      <button
        type="button"
        className="field picker-trigger"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
      >
        {format(value)}
      </button>

      {open && !disabled && (
        <div className="picker-popover">
          <div className="picker-cal-header">
            <button type="button" className="nav-btn" onClick={() => nav(-1)}>‹</button>
            <span className="picker-cal-title">{MONTH_NAMES[viewMonth]} {viewYear}</span>
            <button type="button" className="nav-btn" onClick={() => nav(1)}>›</button>
          </div>
          <div className="picker-cal-grid">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <div key={i} className="picker-cal-dow">{d}</div>
            ))}
            {cells.map((d, i) => {
              const otherMonth = d.getMonth() !== viewMonth
              const selected = d.toDateString() === value.toDateString()
              return (
                <button
                  type="button"
                  key={i}
                  className={`picker-cal-day${otherMonth ? ' other-month' : ''}${selected ? ' selected' : ''}`}
                  onClick={() => pick(d)}
                >
                  {d.getDate()}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
