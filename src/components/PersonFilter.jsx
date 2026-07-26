import { useDragScroll } from '../hooks/useDragScroll'

function initial(name) {
  return name.trim()[0]?.toUpperCase() || '?'
}

/**
 * Header avatar row: tap a person to filter Day/Week/Month/Schedule down
 * to just their events (shared/"Family" events -- person_id null -- always
 * stay visible regardless of filter). "Everyone" is an explicit chip
 * rather than an implicit cleared-filter state, so it's always visible as
 * its own option.
 */
export default function PersonFilter({ people, filterPerson, onSelect }) {
  const scrollRef = useDragScroll('x')

  return (
    <div className="person-filter-row drag-scroll" ref={scrollRef}>
      <button
        type="button"
        className={`avatar-chip everyone-chip${!filterPerson ? ' selected' : ''}`}
        onClick={() => onSelect(null)}
        aria-label="Everyone"
      >
        All
      </button>
      {people.map(p => (
        <button
          type="button"
          key={p.id}
          className={`avatar-chip${filterPerson === p.id ? ' selected' : ''}`}
          style={{ background: p.color }}
          onClick={() => onSelect(filterPerson === p.id ? null : p.id)}
          aria-label={p.name}
        >
          {initial(p.name)}
        </button>
      ))}
    </div>
  )
}
