import { useEffect, useRef } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const ROW_HEIGHT = 36
const VISIBLE_ROWS = 5 // odd, so one row centers exactly under the band
const PADDING = (ROW_HEIGHT * (VISIBLE_ROWS - 1)) / 2

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)
const PERIODS = ['AM', 'PM']

/**
 * One wheel: a native iOS/Android-style spinner rather than a flat tap
 * list. The centered row is picked by scroll position (with momentum +
 * scroll-snap doing the settling), not just by tapping -- flick it and let
 * it land. Tapping a row still jumps straight to it as a shortcut.
 */
function Wheel({ options, value, onSelect, format }) {
  const ref = useDragScroll('y')
  const settleTimer = useRef(null)
  const suppressScrollSelect = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const index = options.indexOf(value)
    if (index >= 0) el.scrollTop = index * ROW_HEIGHT
  }, [])

  function centeredIndex(el) {
    return Math.round(el.scrollTop / ROW_HEIGHT)
  }

  function handleScroll() {
    if (suppressScrollSelect.current) return
    clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(() => {
      const el = ref.current
      if (!el) return
      const index = Math.max(0, Math.min(centeredIndex(el), options.length - 1))
      // Snap precisely to the row rather than relying on CSS scroll-snap
      // alone -- it doesn't reliably re-trigger after a JS-driven drag
      // scroll (see useDragScroll) the way a native touch/wheel gesture does.
      el.scrollTo({ top: index * ROW_HEIGHT, behavior: 'smooth' })
      const opt = options[index]
      if (opt !== value) onSelect(opt)
    }, 120)
  }

  function handleRowTap(opt, index) {
    suppressScrollSelect.current = true
    const el = ref.current
    el?.scrollTo({ top: index * ROW_HEIGHT, behavior: 'smooth' })
    onSelect(opt)
    setTimeout(() => { suppressScrollSelect.current = false }, 350)
  }

  return (
    <div
      className="wheel-col drag-scroll"
      ref={ref}
      onScroll={handleScroll}
      style={{ paddingTop: PADDING, paddingBottom: PADDING }}
    >
      {options.map((opt, i) => (
        <button
          type="button"
          key={opt}
          className={`wheel-row${opt === value ? ' selected' : ''}`}
          style={{ height: ROW_HEIGHT, lineHeight: `${ROW_HEIGHT}px` }}
          onClick={() => handleRowTap(opt, i)}
        >
          {format ? format(opt) : opt}
        </button>
      ))}
    </div>
  )
}

/**
 * value is { hour: 1-12, minute: 0-55 (step 5), period: 'AM'|'PM' }.
 *
 * Three wheels styled like a native iOS/Android time picker (or MUI's
 * MultiSectionDigitalClock): a fixed selection band across the middle,
 * rows fading out toward the top/bottom, momentum scroll-snap settling on
 * a row. Not a native <input type="time"> because that renders as tiny
 * up/down spinners with no touch scrolling on this Chromium kiosk.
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
    <div className="wheel-group">
      <div className="wheel-band" />
      <Wheel options={HOURS} value={value.hour} onSelect={h => onChange({ ...value, hour: h })} />
      <div className="wheel-sep">:</div>
      <Wheel
        options={MINUTES}
        value={value.minute}
        onSelect={m => onChange({ ...value, minute: m })}
        format={m => String(m).padStart(2, '0')}
      />
      <Wheel options={PERIODS} value={value.period} onSelect={p => onChange({ ...value, period: p })} />
    </div>
  )
}
