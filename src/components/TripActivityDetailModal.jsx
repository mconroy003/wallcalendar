import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

// trip_activities.url stays a single text column -- rather than a schema
// migration, multiple links are JSON-encoded into it as a string array.
// parseLinks falls back to treating the raw value as one legacy link
// whenever it isn't (valid JSON) an array, so activities created before
// this existed still show their original link correctly.
export function parseLinks(url) {
  if (!url) return []
  try {
    const parsed = JSON.parse(url)
    if (Array.isArray(parsed)) return parsed.filter(u => typeof u === 'string' && u)
  } catch {
    // Not JSON -- a plain link string from before multi-link existed.
  }
  return [url]
}

export function serializeLinks(links) {
  const clean = links.map(u => u.trim()).filter(Boolean)
  return clean.length ? JSON.stringify(clean) : null
}

export default function TripActivityDetailModal({ activity, onClose, onUpdate, onDelete, locked }) {
  const scrollRef = useDragScroll('y')
  const [title, setTitle] = useState(activity.title)
  const [notes, setNotes] = useState(activity.notes || '')
  const [links, setLinks] = useState(() => parseLinks(activity.url))
  const [newLink, setNewLink] = useState('')

  function commitTitle() {
    const text = title.trim()
    if (text && text !== activity.title) onUpdate(activity.id, { title: text })
    else setTitle(activity.title)
  }
  function commitNotes() {
    onUpdate(activity.id, { notes: notes.trim() || null })
  }
  function addLink() {
    const text = newLink.trim()
    if (!text) return
    const next = [...links, text]
    setLinks(next)
    setNewLink('')
    onUpdate(activity.id, { url: serializeLinks(next) })
  }
  function removeLink(i) {
    const next = links.filter((_, idx) => idx !== i)
    setLinks(next)
    onUpdate(activity.id, { url: serializeLinks(next) })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          <input
            className="field task-inline-edit" autoComplete="off" disabled={locked}
            value={title} onChange={e => setTitle(e.target.value)}
            onBlur={commitTitle} onKeyDown={e => e.key === 'Enter' && commitTitle()}
          />

          <button
            type="button"
            className={`who-chip ${activity.done ? 'selected' : ''}`}
            disabled={locked}
            style={{ marginBottom: 12 }}
            onClick={() => onUpdate(activity.id, { done: !activity.done })}
          >
            {activity.done ? 'Done' : 'Not done yet'}
          </button>

          <label className="field-label" htmlFor="activity-notes">Notes</label>
          <textarea
            id="activity-notes" className="field" rows={3} disabled={locked}
            value={notes} onChange={e => setNotes(e.target.value)} onBlur={commitNotes}
            placeholder="Any details worth remembering"
          />

          <label className="field-label" style={{ marginTop: 4 }}>Links</label>
          <div className="card-list">
            {links.map((url, i) => (
              <div key={i} className="card-row">
                <a
                  className="card-row-title" href={url} target="_blank" rel="noreferrer"
                  style={{ color: 'var(--today-blue)', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {url}
                </a>
                {!locked && (
                  <button className="task-delete" aria-label="Remove link" onClick={() => removeLink(i)}>×</button>
                )}
              </div>
            ))}
            {links.length === 0 && <div className="week-col-empty">No links yet</div>}
          </div>
          {!locked && (
            <div className="list-add-row">
              <input
                className="field" autoComplete="off" placeholder="https://…" style={{ marginBottom: 0 }}
                value={newLink} onChange={e => setNewLink(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addLink()}
              />
              <button className="btn primary" onClick={addLink}>Add</button>
            </div>
          )}

          {!locked && (
            <button
              className="btn danger" style={{ width: '100%', marginTop: 16 }}
              onClick={() => { onDelete(activity.id); onClose() }}
            >
              Delete this activity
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
