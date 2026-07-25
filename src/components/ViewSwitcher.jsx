const VIEWS = ['day', 'week', 'month', 'schedule']

export default function ViewSwitcher({ view, onChange }) {
  return (
    <div className="view-switcher">
      {VIEWS.map(v => (
        <button
          key={v}
          className={`view-tab${view === v ? ' active' : ''}`}
          onClick={() => onChange(v)}
        >
          {v[0].toUpperCase() + v.slice(1)}
        </button>
      ))}
    </div>
  )
}
