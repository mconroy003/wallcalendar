import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

export default function AddTripModal({ onClose, onAdd }) {
  const [title, setTitle] = useState('')
  const [destination, setDestination] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const scrollRef = useDragScroll('y')

  function submit() {
    const text = title.trim()
    if (!text) return
    onAdd({
      title: text,
      destination: destination.trim() || null,
      start_date: startDate || null,
      end_date: endDate || null,
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          <p className="modal-title">Add a trip</p>

          <label className="field-label" htmlFor="trip-title">Trip name</label>
          <input
            id="trip-title" className="field" autoComplete="off"
            value={title} onChange={e => setTitle(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="Hawaii"
            autoFocus
          />

          <label className="field-label" htmlFor="trip-destination">Destination (optional)</label>
          <input
            id="trip-destination" className="field" autoComplete="off"
            value={destination} onChange={e => setDestination(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="Oahu, HI"
          />

          <label className="field-label">Tentative dates (optional -- fill in later if you don't know yet)</label>
          <div className="who-row" style={{ flexWrap: 'nowrap' }}>
            <input
              className="field" type="date"
              value={startDate} onChange={e => setStartDate(e.target.value)}
            />
            <input
              className="field" type="date"
              value={endDate} onChange={e => setEndDate(e.target.value)}
            />
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={submit} disabled={!title.trim()}>Add trip</button>
        </div>
      </div>
    </div>
  )
}
