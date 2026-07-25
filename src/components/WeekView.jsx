import { useDragScroll } from '../hooks/useDragScroll'

function personColor(people, personId) {
  return people.find(p => p.id === personId)?.color || '#70757a'
}

function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function WeekColumn({ day, events, people, onDayTap, onEventTap }) {
  const scrollRef = useDragScroll('y')
  const dayEvents = events
    .filter(e => new Date(e.start_time).toDateString() === day.toDateString())
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
  const isToday = day.toDateString() === new Date().toDateString()

  return (
    <div className="week-col">
      <div className={`week-col-header${isToday ? ' today' : ''}`} onClick={() => onDayTap(day)}>
        <span className="week-col-dow">{day.toLocaleDateString([], { weekday: 'short' })}</span>
        <span className="week-col-date">{day.getDate()}</span>
      </div>
      <div className="week-col-events drag-scroll" ref={scrollRef}>
        {dayEvents.length === 0 && <div className="week-col-empty">No events</div>}
        {dayEvents.map(ev => (
          <div
            key={ev.id}
            className="week-event-card"
            style={{ borderLeftColor: personColor(people, ev.person_id) }}
            onClick={(e) => onEventTap?.(ev, e)}
          >
            <div className="week-event-time">{ev.all_day ? 'All day' : timeLabel(ev.start_time)}</div>
            <div className="week-event-title">{ev.title}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function WeekView({ days, events, people, onDayTap, onEventTap }) {
  return (
    <div className="week-view" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
      {days.map(day => (
        <WeekColumn
          key={day.toISOString()}
          day={day} events={events} people={people}
          onDayTap={onDayTap} onEventTap={onEventTap}
        />
      ))}
    </div>
  )
}
