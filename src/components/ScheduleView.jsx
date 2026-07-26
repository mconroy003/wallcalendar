import { useDragScroll } from '../hooks/useDragScroll'

function personColor(people, personId) {
  if (!personId) return 'var(--today-blue)'
  return people.find(p => p.id === personId)?.color || 'var(--text-muted)'
}

function personName(people, personId) {
  if (!personId) return 'Family'
  return people.find(p => p.id === personId)?.name || 'Unassigned'
}

// A multi-day all-day event only gets one entry here, under its start
// date -- repeating it across every date group it spans would be noisy
// for a week-long trip. "Through <end date>" flags the span instead.
function allDayLabel(ev) {
  const start = new Date(ev.start_time)
  const end = ev.end_time ? new Date(ev.end_time) : start
  if (start.toDateString() === end.toDateString()) return 'All day'
  return `Through ${end.toLocaleDateString([], { month: 'short', day: 'numeric' })}`
}

export default function ScheduleView({ events, people, onEventTap }) {
  const scrollRef = useDragScroll('y')
  const upcoming = [...events]
    .filter(e => new Date(e.end_time || e.start_time) >= new Date(new Date().setHours(0, 0, 0, 0)))
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))

  const grouped = []
  let lastKey = null
  for (const ev of upcoming) {
    const key = new Date(ev.start_time).toDateString()
    if (key !== lastKey) {
      grouped.push({ key, date: new Date(ev.start_time), items: [] })
      lastKey = key
    }
    grouped[grouped.length - 1].items.push(ev)
  }

  return (
    <div className="schedule-view drag-scroll" ref={scrollRef}>
      {grouped.length === 0 && <div className="week-col-empty">Nothing coming up</div>}
      {grouped.map(group => (
        <div key={group.key} className="schedule-group">
          <div className="schedule-date">
            {group.date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          {group.items.map(ev => {
            const color = personColor(people, ev.person_id)
            return (
              <div key={ev.id} className="schedule-card" onClick={(e) => onEventTap?.(ev, e)}>
                <span className="schedule-bar" style={{ background: color }} />
                <span className="schedule-time">
                  {ev.all_day ? allDayLabel(ev) : new Date(ev.start_time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })}
                </span>
                <span className="schedule-title">{ev.title}</span>
                <span className="schedule-person-chip" style={{ background: color }}>
                  {personName(people, ev.person_id)}
                </span>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
