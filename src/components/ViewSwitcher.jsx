import { useDragScroll } from '../hooks/useDragScroll'

const VIEWS = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'chores', label: 'Chores' },
  { id: 'todo', label: 'To-Do' },
  { id: 'grocery', label: 'Grocery' },
  { id: 'meals', label: 'Meals' },
  { id: 'weather', label: 'Weather' },
]

export default function ViewSwitcher({ view, onChange }) {
  const scrollRef = useDragScroll('x')
  return (
    <div className="view-switcher drag-scroll" ref={scrollRef}>
      {VIEWS.map(v => (
        <button
          key={v.id}
          className={`view-tab${view === v.id ? ' active' : ''}`}
          onClick={() => onChange(v.id)}
        >
          {v.label}
        </button>
      ))}
    </div>
  )
}
