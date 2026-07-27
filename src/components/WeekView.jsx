import { useEffect } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const HOUR_HEIGHT = 48 // px per hour row in the scrollable grid
const SLOT_SNAP_MINUTES = 15 // tapping empty grid space rounds to this

const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => {
  if (h === 0) return '12 AM'
  if (h === 12) return '12 PM'
  return h < 12 ? `${h} AM` : `${h - 12} PM`
})

function personColor(people, personId) {
  if (!personId) return 'var(--today-blue)'
  return people.find(p => p.id === personId)?.color || 'var(--text-muted)'
}

function minutesSinceMidnight(date) {
  return date.getHours() * 60 + date.getMinutes()
}

function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
}

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// A multi-day all-day event (a trip, a vacation) needs to show in the
// all-day row of every day it spans, not just its start day. Timed events
// stay matched to their exact start day -- the hour grid has nowhere
// sensible to render a single time-slot block across multiple day columns.
function eventOverlapsDay(event, day) {
  const key = dateKey(day)
  const startKey = dateKey(new Date(event.start_time))
  const endKey = event.end_time ? dateKey(new Date(event.end_time)) : startKey
  return key >= startKey && key <= endKey
}

// Groups events into overlap clusters, then greedily assigns each a column
// within its cluster so overlapping events sit side by side instead of on
// top of each other, the way Google Calendar lays out a busy day.
function layoutColumns(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start)
  const clusters = []
  let current = []
  let clusterEnd = -Infinity
  for (const item of sorted) {
    if (current.length && item.start >= clusterEnd) {
      clusters.push(current)
      current = []
      clusterEnd = -Infinity
    }
    current.push(item)
    clusterEnd = Math.max(clusterEnd, item.end)
  }
  if (current.length) clusters.push(current)

  const placed = []
  for (const cluster of clusters) {
    const columnEnds = []
    const withCol = cluster.map(item => {
      let col = columnEnds.findIndex(end => end <= item.start)
      if (col === -1) {
        col = columnEnds.length
        columnEnds.push(item.end)
      } else {
        columnEnds[col] = item.end
      }
      return { ...item, col }
    })
    const cols = columnEnds.length
    for (const item of withCol) placed.push({ ...item, cols })
  }
  return placed
}

function DayColumn({ day, events, people, isToday, onSlotTap, onEventTap, maxAllDayRows }) {
  const allDayEvents = events.filter(e => e.all_day)
  const timedEvents = events
    .filter(e => !e.all_day)
    .map(e => {
      const start = minutesSinceMidnight(new Date(e.start_time))
      const rawEnd = e.end_time ? minutesSinceMidnight(new Date(e.end_time)) : start + 30
      // Clamp events that run past midnight (or have a bad/zero duration) so
      // they still render as a sane block within this one day's grid.
      const end = Math.max(rawEnd > start ? rawEnd : start + 30, start + 15)
      return { event: e, start, end: Math.min(end, 24 * 60) }
    })
  const laidOut = layoutColumns(timedEvents)

  function handleGridClick(e) {
    if (e.target !== e.currentTarget) return
    const rect = e.currentTarget.getBoundingClientRect()
    const rawMinutes = ((e.clientY - rect.top) / HOUR_HEIGHT) * 60
    const snapped = Math.round(rawMinutes / SLOT_SNAP_MINUTES) * SLOT_SNAP_MINUTES
    const tapped = new Date(day)
    tapped.setHours(0, Math.max(0, Math.min(snapped, 23 * 60 + 45)), 0, 0)
    onSlotTap(tapped)
  }

  return (
    <div className="day-col">
      {maxAllDayRows > 0 && (
        <div className="day-col-allday">
          {allDayEvents.map(ev => (
            <div
              key={ev.id}
              className="day-event-chip"
              style={{ background: personColor(people, ev.person_id) }}
              onClick={e => onEventTap(ev, e)}
            >
              {ev.title}
            </div>
          ))}
          {/* Invisible placeholders so every day column reserves the same
              number of chip-rows -- otherwise a day with fewer (or zero)
              all-day events than its neighbors gets a shorter all-day box,
              and the hour grid below starts at a different height per
              column instead of lining up across the week. */}
          {Array.from({ length: maxAllDayRows - allDayEvents.length }).map((_, i) => (
            <div key={`pad-${i}`} className="day-event-chip" style={{ visibility: 'hidden' }} aria-hidden="true">
              &nbsp;
            </div>
          ))}
        </div>
      )}
      <div className="day-col-grid" style={{ height: HOUR_HEIGHT * 24 }} onClick={handleGridClick}>
        {HOUR_LABELS.map((_, h) => (
          <div key={h} className="day-col-hour-line" style={{ top: h * HOUR_HEIGHT }} />
        ))}
        {isToday && <NowLine />}
        {laidOut.map(({ event, start, end, col, cols }) => {
          const color = personColor(people, event.person_id)
          return (
            <div
              key={event.id}
              className="day-event-block"
              style={{
                top: (start / 60) * HOUR_HEIGHT,
                height: Math.max(((end - start) / 60) * HOUR_HEIGHT - 2, 20),
                left: `${(col / cols) * 100}%`,
                width: `${100 / cols}%`,
                borderLeftColor: color,
                background: `color-mix(in srgb, ${color} 18%, var(--panel))`,
              }}
              onClick={e => onEventTap(event, e)}
            >
              <div className="day-event-title">{event.title}</div>
              <div className="day-event-time">{timeLabel(event.start_time)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function NowLine() {
  const now = new Date()
  const top = (minutesSinceMidnight(now) / 60) * HOUR_HEIGHT
  return (
    <div className="now-line" style={{ top }}>
      <span className="now-dot" />
    </div>
  )
}

export default function WeekView({ days, events, people, onDayTap, onEventTap }) {
  const scrollRef = useDragScroll('y')
  const today = new Date()

  // Computed once per render and reused for both the header-row alignment
  // (maxAllDayRows) and each day's own event list, rather than filtering
  // the same events twice per day.
  const eventsByDay = days.map(day => events.filter(e => (
    e.all_day
      ? eventOverlapsDay(e, day)
      : new Date(e.start_time).toDateString() === day.toDateString()
  )))
  const maxAllDayRows = Math.max(0, ...eventsByDay.map(dayEvents => dayEvents.filter(e => e.all_day).length))

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    // Center the grid on right now rather than always landing on the same
    // fixed hour, so a glance at the wall doesn't need a scroll first.
    const nowPos = (minutesSinceMidnight(today) / 60) * HOUR_HEIGHT
    el.scrollTop = Math.max(0, nowPos - el.clientHeight / 2)
  }, [])

  return (
    <div className="hour-grid-view">
      <div className="hour-grid-headers">
        <div className="hour-gutter-spacer" />
        {days.map(day => {
          const isToday = day.toDateString() === today.toDateString()
          return (
            <div
              key={day.toISOString()}
              className={`week-col-header${isToday ? ' today' : ''}`}
              onClick={() => onDayTap(day)}
            >
              <span className="week-col-dow">{day.toLocaleDateString([], { weekday: 'short' })}</span>
              <span className="week-col-date">{day.getDate()}</span>
            </div>
          )
        })}
      </div>
      <div className="hour-grid-scroll drag-scroll" ref={scrollRef}>
        <div className="hour-gutter">
          {maxAllDayRows > 0 && (
            // Matches the day columns' all-day box exactly (same class,
            // same chip count) so the hour labels below start at the same
            // height as the actual hour-grid lines next to them, instead
            // of lining up with the top of the all-day row instead.
            <div className="day-col-allday" style={{ visibility: 'hidden' }} aria-hidden="true">
              {Array.from({ length: maxAllDayRows }).map((_, i) => (
                <div key={i} className="day-event-chip">&nbsp;</div>
              ))}
            </div>
          )}
          <div style={{ position: 'relative' }}>
            {HOUR_LABELS.map((label, h) => (
              <div key={h} className="hour-gutter-label" style={{ top: h * HOUR_HEIGHT }}>
                {label}
              </div>
            ))}
          </div>
        </div>
        {days.map((day, i) => {
          return (
            <DayColumn
              key={day.toISOString()}
              day={day}
              events={eventsByDay[i]}
              people={people}
              isToday={day.toDateString() === today.toDateString()}
              onSlotTap={onDayTap}
              onEventTap={onEventTap}
              maxAllDayRows={maxAllDayRows}
            />
          )
        })}
      </div>
    </div>
  )
}
