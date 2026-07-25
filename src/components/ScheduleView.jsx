import { useDragScroll } from '../hooks/useDragScroll'

function personColor(people, personId) {
  return people.find(p => p.id === personId)?.color || '#70757a'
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
          {group.items.map(ev => (
            <div key={ev.id} className="schedule-row" onClick={(e) => onEventTap?.(ev, e)}>
              <span className="schedule-dot" style={{ background: personColor(people, ev.person_id) }} />
              <span className="schedule-time">
                {ev.all_day ? 'All day' : new Date(ev.start_time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </span>
              <span className="schedule-title">{ev.title}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
