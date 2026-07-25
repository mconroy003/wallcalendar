import { useDragScroll } from '../hooks/useDragScroll'

export default function PersonLegend({ people }) {
  const scrollRef = useDragScroll('x')
  if (!people.length) return null
  return (
    <div className="person-legend drag-scroll" ref={scrollRef}>
      {people.map(p => (
        <div key={p.id} className="person-chip">
          <span className="person-dot" style={{ background: p.color }} />
          {p.name}
        </div>
      ))}
    </div>
  )
}
