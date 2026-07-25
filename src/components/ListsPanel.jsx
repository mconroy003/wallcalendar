import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

export default function ListsPanel({ lists, onToggleItem, onAddItem, onRenameItem, onDeleteItem, onClose, locked }) {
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
    <div className="side-panel-backdrop" onClick={onClose}>
      <div className="side-panel drag-scroll" ref={scrollRef} onClick={e => e.stopPropagation()}>
        <div className="side-panel-header">
          <h2 className="side-panel-title">Lists</h2>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        {lists.map(list => (
          <div key={list.id} className="list-block">
            <div className="list-block-title">{list.name}</div>
            <div className="task-list">
              {list.items.map(item => (
                <div key={item.id} className={`task-row${item.done ? ' done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={locked}
                    onChange={() => onToggleItem(item)}
                  />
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
                    <span className="task-title" onClick={() => startEdit(item)}>{item.text}</span>
                  )}
                  {!locked && (
                    <button
                      className="task-delete"
                      aria-label="Delete item"
                      onClick={() => onDeleteItem(item.id)}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!locked && (
              <div className="list-add-row">
                <input
                  className="field"
                  autoComplete="off"
                  style={{ marginBottom: 0 }}
                  placeholder="Add item"
                  value={drafts[list.id] || ''}
                  onChange={e => setDrafts(prev => ({ ...prev, [list.id]: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && submit(list.id)}
                />
                <button className="btn primary" onClick={() => submit(list.id)}>Add</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
