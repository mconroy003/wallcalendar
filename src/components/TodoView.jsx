import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

export default function TodoView({ lists, onToggleItem, onAddItem, onRenameItem, onDeleteItem, locked }) {
  const [drafts, setDrafts] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  const scrollRef = useDragScroll('y')

  function submit(listId) {
    const text = (drafts[listId] || '').trim()
    if (!text) return
    onAddItem(listId, text)
    setDrafts(prev => ({ ...prev, [listId]: '' }))
  }
  function startEdit(item) {
    if (locked) return
    setEditingId(item.id)
    setEditValue(item.text)
  }
  function commitEdit() {
    const text = editValue.trim()
    if (text) onRenameItem(editingId, text)
    setEditingId(null)
  }

  return (
    <div className="main-view drag-scroll" ref={scrollRef}>
      {lists.map(list => (
        <div key={list.id} className="list-block">
          {lists.length > 1 && <div className="list-block-title">{list.name}</div>}
          <div className="card-list">
            {list.items.map(item => (
              <div key={item.id} className="card-row">
                <button
                  type="button"
                  className={`check-box${item.done ? ' checked' : ''}`}
                  disabled={locked}
                  onClick={() => onToggleItem(item)}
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
                    {item.text}
                  </div>
                )}
                {!locked && (
                  <button className="task-delete" aria-label="Delete item" onClick={() => onDeleteItem(item.id)}>×</button>
                )}
              </div>
            ))}
            {list.items.length === 0 && <div className="week-col-empty">Nothing to do</div>}
          </div>
          {!locked && (
            <div className="list-add-row">
              <input
                className="field"
                autoComplete="off"
                style={{ marginBottom: 0 }}
                placeholder="Add a to-do…"
                value={drafts[list.id] || ''}
                onChange={e => setDrafts(prev => ({ ...prev, [list.id]: e.target.value }))}
                onKeyDown={e => e.key === 'Enter' && submit(list.id)}
              />
              <button className="btn primary" onClick={() => submit(list.id)}>Add</button>
            </div>
          )}
        </div>
      ))}
      {lists.length === 0 && <div className="week-col-empty">No to-do lists yet</div>}
    </div>
  )
}
