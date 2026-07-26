import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const SIZES = ['small', 'medium', 'large']
const PRIORITIES = ['low', 'medium', 'high']
const PRIORITY_LABEL = { high: 'High priority', medium: 'Medium priority', low: 'Low priority' }
const PRIORITY_ORDER = ['high', 'medium', 'low']

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function groupByPriority(items) {
  const groups = {}
  for (const item of items) {
    const p = item.priority || 'medium'
    ;(groups[p] = groups[p] || []).push(item)
  }
  return PRIORITY_ORDER.filter(p => groups[p]).map(p => ({ priority: p, items: groups[p] }))
}

export default function ProjectsView({ projects, onAdd, onUpdate, onDelete, locked }) {
  const [title, setTitle] = useState('')
  const [newSize, setNewSize] = useState('medium')
  const [newPriority, setNewPriority] = useState('medium')
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  // Which item's size/priority chip row is expanded -- one at a time.
  const [pickerFor, setPickerFor] = useState(null) // { id, field: 'size' | 'priority' }
  const scrollRef = useDragScroll('y')

  function submit() {
    const text = title.trim()
    if (!text) return
    onAdd({ title: text, size: newSize, priority: newPriority })
    setTitle('')
  }
  function startEdit(item) {
    if (locked) return
    setEditingId(item.id)
    setEditValue(item.title)
  }
  function commitEdit() {
    const text = editValue.trim()
    if (text) onUpdate(editingId, { title: text })
    setEditingId(null)
  }
  function togglePicker(id, field) {
    setPickerFor(prev => (prev?.id === id && prev?.field === field) ? null : { id, field })
  }
  function pick(id, field, value) {
    onUpdate(id, { [field]: value })
    setPickerFor(null)
  }

  const groups = groupByPriority(projects)

  return (
    <div className="main-view drag-scroll" ref={scrollRef}>
      <div className="main-view-title">House Projects</div>

      {groups.map(g => (
        <div key={g.priority} className="grocery-group">
          <div className="grocery-category">{PRIORITY_LABEL[g.priority]}</div>
          <div className="card-list">
            {g.items.map(item => (
              <div key={item.id}>
                <div className="card-row">
                  <button
                    type="button"
                    className={`check-box${item.done ? ' checked' : ''}`}
                    disabled={locked}
                    onClick={() => onUpdate(item.id, { done: !item.done })}
                    aria-label={item.done ? 'Mark not done' : 'Mark done'}
                  >
                    {item.done && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                        <path d="M5 13l4 4L19 7" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                  {editingId === item.id ? (
                    <input
                      className="field task-inline-edit"
                      autoComplete="off"
                      value={editValue}
                      autoFocus
                      onChange={e => setEditValue(e.target.value)}
                      onBlur={commitEdit}
                      onKeyDown={e => e.key === 'Enter' && commitEdit()}
                    />
                  ) : (
                    <div className={`card-row-title${item.done ? ' done' : ''}`} onClick={() => startEdit(item)}>
                      {item.title}
                    </div>
                  )}
                  <button
                    type="button"
                    className="grocery-category-tag"
                    disabled={locked}
                    onClick={() => togglePicker(item.id, 'size')}
                  >
                    {cap(item.size || 'medium')}
                  </button>
                  <button
                    type="button"
                    className={`grocery-category-tag project-priority-tag priority-${item.priority || 'medium'}`}
                    disabled={locked}
                    onClick={() => togglePicker(item.id, 'priority')}
                  >
                    {cap(item.priority || 'medium')}
                  </button>
                  {!locked && (
                    <button className="task-delete" aria-label="Delete project" onClick={() => onDelete(item.id)}>×</button>
                  )}
                </div>
                {pickerFor?.id === item.id && pickerFor.field === 'size' && (
                  <div className="who-row grocery-category-picker">
                    {SIZES.map(s => (
                      <button
                        key={s} type="button"
                        className={`who-chip ${(item.size || 'medium') === s ? 'selected' : ''}`}
                        onClick={() => pick(item.id, 'size', s)}
                      >
                        {cap(s)}
                      </button>
                    ))}
                  </div>
                )}
                {pickerFor?.id === item.id && pickerFor.field === 'priority' && (
                  <div className="who-row grocery-category-picker">
                    {PRIORITIES.map(p => (
                      <button
                        key={p} type="button"
                        className={`who-chip ${(item.priority || 'medium') === p ? 'selected' : ''}`}
                        onClick={() => pick(item.id, 'priority', p)}
                      >
                        {cap(p)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      {projects.length === 0 && <div className="week-col-empty">No house projects yet</div>}

      {!locked && (
        <div className="list-add-row-stacked">
          <input
            className="field"
            autoComplete="off"
            placeholder="New project"
            value={title}
            onChange={e => setTitle(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
          />
          <label className="field-label">Size</label>
          <div className="who-row">
            {SIZES.map(s => (
              <button
                key={s} type="button"
                className={`who-chip ${newSize === s ? 'selected' : ''}`}
                onClick={() => setNewSize(s)}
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
                className={`who-chip ${newPriority === p ? 'selected' : ''}`}
                onClick={() => setNewPriority(p)}
              >
                {cap(p)}
              </button>
            ))}
          </div>
          <button className="btn primary" onClick={submit}>Add project</button>
        </div>
      )}
    </div>
  )
}
