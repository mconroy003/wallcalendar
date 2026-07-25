import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function TasksPanel({
  tasks, people, taskCompletions, onToggle, onAdd, onRename, onDelete, onClose, locked,
}) {
  const today = todayKey()
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newPerson, setNewPerson] = useState(people[0]?.id ?? null)
  const scrollRef = useDragScroll('y')

  function personName(id) {
    return people.find(p => p.id === id)?.name || 'Anyone'
  }
  function personColor(id) {
    return people.find(p => p.id === id)?.color || '#70757a'
  }
  function isDone(taskId) {
    return taskCompletions.some(c => c.task_id === taskId && c.for_date === today)
  }

  function startEdit(task) {
    if (locked) return
    setEditingId(task.id)
    setEditValue(task.title)
  }

  function commitEdit() {
    const text = editValue.trim()
    if (text) onRename(editingId, text)
    setEditingId(null)
  }

  function submitAdd() {
    const text = newTitle.trim()
    if (!text) return
    onAdd({ title: text, person_id: newPerson, recurrence: 'daily' })
    setNewTitle('')
  }

  return (
    <div className="side-panel-backdrop" onClick={onClose}>
      <div className="side-panel drag-scroll" ref={scrollRef} onClick={e => e.stopPropagation()}>
        <div className="side-panel-header">
          <h2 className="side-panel-title">Today's chores</h2>
          <button className="btn" onClick={onClose}>Close</button>
        </div>

        <div className="task-list">
          {tasks.map(task => (
            <div key={task.id} className={`task-row${isDone(task.id) ? ' done' : ''}`}>
              <input
                type="checkbox"
                checked={isDone(task.id)}
                disabled={locked}
                onChange={() => onToggle(task.id, today, task.person_id)}
              />
              {editingId === task.id ? (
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
                <span className="task-title" onClick={() => startEdit(task)}>{task.title}</span>
              )}
              <span className="task-person" style={{ color: personColor(task.person_id) }}>
                {personName(task.person_id)}
              </span>
              {!locked && (
                <button
                  className="task-delete"
                  aria-label="Delete chore"
                  onClick={() => onDelete(task.id)}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {tasks.length === 0 && <div className="week-col-empty">No chores set up yet</div>}
        </div>

        {!locked && (
          <div className="list-add-row list-add-row-stacked">
            <input
              className="field"
              autoComplete="off"
              placeholder="New chore"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitAdd()}
            />
            {people.length > 0 && (
              <div className="who-row">
                {people.map(p => (
                  <button
                    key={p.id} type="button"
                    className={`who-chip ${newPerson === p.id ? 'selected' : ''}`}
                    onClick={() => setNewPerson(p.id)}
                  >
                    <span className="who-dot" style={{ background: p.color }} />
                    {p.name}
                  </button>
                ))}
              </div>
            )}
            <button className="btn primary" onClick={submitAdd}>Add chore</button>
          </div>
        )}
      </div>
    </div>
  )
}
