import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const SIZES = ['small', 'medium', 'large']
const PRIORITIES = ['low', 'medium', 'high']

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export default function AddProjectModal({ onClose, onAdd }) {
  const [title, setTitle] = useState('')
  const [size, setSize] = useState('medium')
  const [priority, setPriority] = useState('medium')
  const scrollRef = useDragScroll('y')

  function submit() {
    const text = title.trim()
    if (!text) return
    onAdd({ title: text, size, priority })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          <p className="modal-title">Add a house project</p>

          <label className="field-label" htmlFor="project-title">Project</label>
          <input
            id="project-title" className="field" autoComplete="off"
            value={title} onChange={e => setTitle(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="Repaint the deck"
            autoFocus
          />

          <label className="field-label">Size</label>
          <div className="who-row">
            {SIZES.map(s => (
              <button
                key={s} type="button"
                className={`who-chip ${size === s ? 'selected' : ''}`}
                onClick={() => setSize(s)}
              >
                {cap(s)}
              </button>
            ))}
          </div>

          <label className="field-label">Priority</label>
          <div className="who-row">
            {PRIORITIES.map(p => (
              <button
                key={p} type="button"
                className={`who-chip ${priority === p ? 'selected' : ''}`}
                onClick={() => setPriority(p)}
              >
                {cap(p)}
              </button>
            ))}
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={submit} disabled={!title.trim()}>Add project</button>
        </div>
      </div>
    </div>
  )
}
