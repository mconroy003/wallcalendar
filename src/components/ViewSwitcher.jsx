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
  { id: 'projects', label: 'Projects' },
  { id: 'trips', label: 'Trips' },
  { id: 'weather', label: 'Weather' },
]

export default function ViewSwitcher({ view, onChange, choresEnabled = true }) {
  const scrollRef = useDragScroll('x')
  const views = choresEnabled ? VIEWS : VIEWS.filter(v => v.id !== 'chores')
  return (
    <div className="view-switcher drag-scroll" ref={scrollRef}>
      {views.map(v => (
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
