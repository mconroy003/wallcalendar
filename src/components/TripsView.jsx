import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'
import AddTripModal from './AddTripModal'
import TripDetailModal from './TripDetailModal'

const STATUS_ORDER = ['booked', 'planning', 'idea', 'done']
const STATUS_LABEL = { booked: 'Booked', planning: 'Planning', idea: 'Ideas', done: 'Done' }

function formatRange(start, end) {
  if (!start && !end) return 'Tentative'
  const opts = { month: 'short', day: 'numeric' }
  const startLabel = start ? new Date(`${start}T00:00`).toLocaleDateString([], opts) : '?'
  const endLabel = end ? new Date(`${end}T00:00`).toLocaleDateString([], opts) : '?'
  return start === end ? startLabel : `${startLabel} - ${endLabel}`
}

function groupByStatus(trips) {
  const groups = {}
  for (const trip of trips) {
    const s = trip.status || 'idea'
    ;(groups[s] = groups[s] || []).push(trip)
  }
  return STATUS_ORDER.filter(s => groups[s]).map(s => ({ status: s, trips: groups[s] }))
}

export default function TripsView({
  trips, onAdd, onUpdate, onDelete,
  onAddActivity, onUpdateActivity, onDeleteActivity, locked,
}) {
  const [adding, setAdding] = useState(false)
  const [openTripId, setOpenTripId] = useState(null)
  const scrollRef = useDragScroll('y')

  const groups = groupByStatus(trips)
  const openTrip = trips.find(t => t.id === openTripId) || null

  return (
    <div className="main-view drag-scroll" ref={scrollRef}>
      <div className="main-view-title">Trip Planner</div>

      {groups.map(g => (
        <div key={g.status} className="grocery-group">
          <div className="grocery-category">{STATUS_LABEL[g.status]}</div>
          <div className="card-list">
            {g.trips.map(trip => (
              <div key={trip.id} className="card-row" onClick={() => setOpenTripId(trip.id)}>
                <div className="card-row-main">
                  <div className="card-row-title">{trip.title}</div>
                  <div className="card-row-sub">
                    {trip.destination ? `${trip.destination} · ` : ''}{formatRange(trip.start_date, trip.end_date)}
                  </div>
                </div>
                {!locked && (
                  <button
                    className="task-delete"
                    aria-label={`Delete ${trip.title}`}
                    onClick={e => { e.stopPropagation(); onDelete(trip.id) }}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      {trips.length === 0 && <div className="week-col-empty">No trips yet</div>}

      {!locked && (
        <button className="btn primary" style={{ width: '100%' }} onClick={() => setAdding(true)}>
          + Add trip
        </button>
      )}

      {adding && (
        <AddTripModal onClose={() => setAdding(false)} onAdd={input => { onAdd(input); setAdding(false) }} />
      )}

      {openTrip && (
        <TripDetailModal
          trip={openTrip}
          onClose={() => setOpenTripId(null)}
          onUpdate={onUpdate}
          onDelete={id => { onDelete(id); setOpenTripId(null) }}
          onAddActivity={onAddActivity}
          onUpdateActivity={onUpdateActivity}
          onDeleteActivity={onDeleteActivity}
          locked={locked}
        />
      )}
    </div>
  )
}
