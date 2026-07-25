export default function PersonLegend({ people }) {
  if (!people.length) return null
  return (
    <div className="person-legend">
      {people.map(p => (
        <div key={p.id} className="person-chip">
          <span className="person-dot" style={{ background: p.color }} />
          {p.name}
        </div>
      ))}
    </div>
  )
}
