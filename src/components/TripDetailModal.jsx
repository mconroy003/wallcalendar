import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const STATUSES = ['idea', 'planning', 'booked', 'done']

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function formatRange(start, end) {
  if (!start && !end) return 'Tentative -- no dates yet'
  const opts = { month: 'short', day: 'numeric' }
  const startLabel = start ? new Date(`${start}T00:00`).toLocaleDateString([], opts) : '?'
  const endLabel = end ? new Date(`${end}T00:00`).toLocaleDateString([], opts) : '?'
  return start === end ? startLabel : `${startLabel} - ${endLabel}`
}

export default function TripDetailModal({
  trip, onClose, onUpdate, onDelete,
  onAddActivity, onUpdateActivity, onDeleteActivity, locked,
}) {
  const scrollRef = useDragScroll('y')
  const [editingField, setEditingField] = useState(null) // 'title' | 'destination' | null
  const [fieldValue, setFieldValue] = useState('')
  const [startDate, setStartDate] = useState(trip.start_date || '')
  const [endDate, setEndDate] = useState(trip.end_date || '')
  const [editingDates, setEditingDates] = useState(false)
  const [notes, setNotes] = useState(trip.notes || '')
  const [newActivityTitle, setNewActivityTitle] = useState('')
  const [newActivityUrl, setNewActivityUrl] = useState('')
  const [editingUrlFor, setEditingUrlFor] = useState(null)
  const [urlDraft, setUrlDraft] = useState('')
  const [editingActivityId, setEditingActivityId] = useState(null)
  const [editingActivityValue, setEditingActivityValue] = useState('')

  function startFieldEdit(field) {
    if (locked) return
    setEditingField(field)
    setFieldValue(trip[field] || '')
  }
  function commitFieldEdit() {
    const text = fieldValue.trim()
    if (editingField === 'title' && !text) { setEditingField(null); return }
    onUpdate(trip.id, { [editingField]: text || null })
    setEditingField(null)
  }
  function commitDates() {
    onUpdate(trip.id, { start_date: startDate || null, end_date: endDate || null })
    setEditingDates(false)
  }
  function commitNotes() {
    onUpdate(trip.id, { notes: notes.trim() || null })
  }
  function submitActivity() {
    const text = newActivityTitle.trim()
    if (!text) return
    onAddActivity(trip.id, { title: text, url: newActivityUrl.trim() || null })
    setNewActivityTitle('')
    setNewActivityUrl('')
  }
  function startActivityEdit(activity) {
    if (locked) return
    setEditingActivityId(activity.id)
    setEditingActivityValue(activity.title)
  }
  function commitActivityEdit() {
    const text = editingActivityValue.trim()
    if (text) onUpdateActivity(editingActivityId, { title: text })
    setEditingActivityId(null)
  }
  function startUrlEdit(activity) {
    if (locked) return
    setEditingUrlFor(activity.id)
    setUrlDraft(activity.url || '')
  }
  function commitUrlEdit() {
    onUpdateActivity(editingUrlFor, { url: urlDraft.trim() || null })
    setEditingUrlFor(null)
  }
  function startTripUrlEdit() {
    if (locked) return
    setEditingUrlFor('trip')
    setUrlDraft(trip.url || '')
  }
  function commitTripUrlEdit() {
    onUpdate(trip.id, { url: urlDraft.trim() || null })
    setEditingUrlFor(null)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          {editingField === 'title' ? (
            <input
              className="field task-inline-edit" autoComplete="off" autoFocus
              value={fieldValue} onChange={e => setFieldValue(e.target.value)}
              onBlur={commitFieldEdit} onKeyDown={e => e.key === 'Enter' && commitFieldEdit()}
            />
          ) : (
            <p className="modal-title" onClick={() => startFieldEdit('title')}>{trip.title}</p>
          )}

          {editingField === 'destination' ? (
            <input
              className="field task-inline-edit" autoComplete="off" autoFocus
              value={fieldValue} onChange={e => setFieldValue(e.target.value)}
              onBlur={commitFieldEdit} onKeyDown={e => e.key === 'Enter' && commitFieldEdit()}
              placeholder="Destination"
            />
          ) : (
            <p className="field-label" onClick={() => startFieldEdit('destination')}>
              {trip.destination || 'Add a destination…'}
            </p>
          )}

          {trip.url ? (
            <a
              className="grocery-category-tag" href={trip.url} target="_blank" rel="noreferrer"
              style={{ display: 'inline-block', marginBottom: 12 }}
            >
              Link ↗
            </a>
          ) : (
            <button
              type="button" className="grocery-category-tag" disabled={locked}
              style={{ marginBottom: 12 }} onClick={startTripUrlEdit}
            >
              + Link
            </button>
          )}
          {editingUrlFor === 'trip' && (
            <div className="who-row grocery-category-picker" style={{ margin: '0 0 12px', flexWrap: 'nowrap' }}>
              <input
                className="field" autoComplete="off" autoFocus placeholder="https://…"
                value={urlDraft} onChange={e => setUrlDraft(e.target.value)}
                onBlur={commitTripUrlEdit} onKeyDown={e => e.key === 'Enter' && commitTripUrlEdit()}
              />
            </div>
          )}

          <label className="field-label" style={{ marginTop: 8 }}>Status</label>
          <div className="who-row">
            {STATUSES.map(s => (
              <button
                key={s} type="button"
                className={`who-chip ${trip.status === s ? 'selected' : ''}`}
                disabled={locked}
                onClick={() => onUpdate(trip.id, { status: s })}
              >
                {cap(s)}
              </button>
            ))}
          </div>

          <label className="field-label">Dates</label>
          {editingDates ? (
            <>
              <div className="who-row" style={{ flexWrap: 'nowrap' }}>
                <input className="field" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
                <input className="field" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
              </div>
              <button className="btn" onClick={commitDates}>Save dates</button>
            </>
          ) : (
            <p className="card-row-title" onClick={() => !locked && setEditingDates(true)}>
              {formatRange(trip.start_date, trip.end_date)}
            </p>
          )}

          <label className="field-label" style={{ marginTop: 12 }} htmlFor="trip-notes">Notes</label>
          <textarea
            id="trip-notes" className="field" rows={3} disabled={locked}
            value={notes} onChange={e => setNotes(e.target.value)} onBlur={commitNotes}
            placeholder="Anything else worth remembering about this trip"
          />

          <label className="field-label" style={{ marginTop: 16 }}>Activities</label>
          <div className="card-list">
            {trip.activities.map(activity => (
              <div key={activity.id}>
                <div className="card-row">
                  <button
                    type="button"
                    className={`check-box${activity.done ? ' checked' : ''}`}
                    disabled={locked}
                    onClick={() => onUpdateActivity(activity.id, { done: !activity.done })}
                    aria-label={activity.done ? 'Mark not done' : 'Mark done'}
                  >
                    {activity.done && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                        <path d="M5 13l4 4L19 7" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                  {editingActivityId === activity.id ? (
                    <input
                      className="field task-inline-edit" autoComplete="off" autoFocus
                      value={editingActivityValue}
                      onChange={e => setEditingActivityValue(e.target.value)}
                      onBlur={commitActivityEdit}
                      onKeyDown={e => e.key === 'Enter' && commitActivityEdit()}
                    />
                  ) : (
                    <div className={`card-row-title${activity.done ? ' done' : ''}`} onClick={() => startActivityEdit(activity)}>
                      {activity.title}
                    </div>
                  )}
                  {activity.url ? (
                    <a
                      className="grocery-category-tag" href={activity.url} target="_blank" rel="noreferrer"
                      onClick={e => e.stopPropagation()}
                    >
                      Link ↗
                    </a>
                  ) : (
                    <button type="button" className="grocery-category-tag" disabled={locked} onClick={() => startUrlEdit(activity)}>
                      + Link
                    </button>
                  )}
                  {!locked && (
                    <button className="task-delete" aria-label="Delete activity" onClick={() => onDeleteActivity(activity.id)}>×</button>
                  )}
                </div>
                {editingUrlFor === activity.id && (
                  <div className="who-row grocery-category-picker" style={{ flexWrap: 'nowrap' }}>
                    <input
                      className="field" autoComplete="off" autoFocus placeholder="https://…"
                      value={urlDraft} onChange={e => setUrlDraft(e.target.value)}
                      onBlur={commitUrlEdit} onKeyDown={e => e.key === 'Enter' && commitUrlEdit()}
                    />
                  </div>
                )}
              </div>
            ))}
            {trip.activities.length === 0 && <div className="week-col-empty">No activities yet</div>}
          </div>

          {!locked && (
            <div className="list-add-row list-add-row-stacked" style={{ marginTop: 16, gap: 12 }}>
              <input
                className="field" autoComplete="off" placeholder="Activity name"
                value={newActivityTitle}
                onChange={e => setNewActivityTitle(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submitActivity()}
              />
              <input
                className="field" autoComplete="off" placeholder="Link (optional)"
                value={newActivityUrl}
                onChange={e => setNewActivityUrl(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submitActivity()}
              />
              <button className="btn primary" onClick={submitActivity}>Add activity</button>
            </div>
          )}

          {!locked && (
            <button className="btn danger" style={{ width: '100%', marginTop: 16 }} onClick={() => onDelete(trip.id)}>
              Delete this trip
            </button>
          )}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
