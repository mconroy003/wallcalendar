import { useEffect } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)
const PERIODS = ['AM', 'PM']

function ScrollColumn({ options, value, onSelect, format }) {
  const ref = useDragScroll('y')

  // Center the selected row when the column mounts/opens, rather than
  // starting scrolled to the top -- the whole point is to land on what's
  // already chosen.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const selected = el.querySelector('.picker-time-selected')
    if (selected) {
      el.scrollTop = selected.offsetTop - el.clientHeight / 2 + selected.clientHeight / 2
    }
  }, [])

  return (
    <div className="picker-time-col drag-scroll" ref={ref}>
      {options.map(opt => (
        <button
          type="button"
          key={opt}
          className={`picker-time-row${opt === value ? ' picker-time-selected' : ''}`}
          onClick={() => onSelect(opt)}
        >
          {format ? format(opt) : opt}
        </button>
      ))}
    </div>
  )
}

/**
 * value is { hour: 1-12, minute: 0-55 (step 5), period: 'AM'|'PM' }.
 * Three independently scrollable columns rather than a native <input
 * type="time">, which on this Chromium kiosk renders as tiny up/down
 * spinners with no touch scrolling at all.
 */
export default function TimePicker({ value, onChange, disabled }) {
  if (disabled) {
    return (
      <div className="field" style={{ opacity: 0.6 }}>
        {value.hour}:{String(value.minute).padStart(2, '0')} {value.period}
      </div>
    )
  }

  return (
    <div className="picker-time">
      <ScrollColumn options={HOURS} value={value.hour} onSelect={h => onChange({ ...value, hour: h })} />
      <div className="picker-time-sep">:</div>
      <ScrollColumn
        options={MINUTES}
        value={value.minute}
        onSelect={m => onChange({ ...value, minute: m })}
        format={m => String(m).padStart(2, '0')}
      />
      <ScrollColumn options={PERIODS} value={value.period} onSelect={p => onChange({ ...value, period: p })} />
    </div>
  )
}
