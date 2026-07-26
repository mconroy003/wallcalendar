import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

function todayKey() {
  return dateKey(new Date())
}
function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// `new Date("YYYY-MM-DD")` parses as UTC midnight, not local midnight --
// on this Pi (America/Chicago, UTC-5) that silently lands on the previous
// day, which made every streak read as 0 no matter what was checked off.
// Building the Date from its parts instead keeps it in local time.
function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// Consecutive completed days counting back from today. If today isn't done
// yet, start from yesterday instead -- an unfinished-today chore shouldn't
// zero out an otherwise-intact streak. Only as accurate as the completion
// history that's actually loaded (useCalendarData fetches a 30-day window).
function computeStreak(taskId, completions, today) {
  const done = new Set(completions.filter(c => c.task_id === taskId).map(c => c.for_date))
  const cursor = parseDateKey(today)
  if (!done.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (done.has(dateKey(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

const RECURRENCE_LABEL = { daily: 'Every day', weekly: 'Every week', once: 'One time' }

export default function ChoresView({ tasks, people, taskCompletions, onToggle, onAdd, onRename, onDelete, locked }) {
  const today = todayKey()
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newPerson, setNewPerson] = useState(people[0]?.id ?? null)
  const scrollRef = useDragScroll('y')

  function personName(id) { return people.find(p => p.id === id)?.name || 'Anyone' }
  function personColor(id) { return people.find(p => p.id === id)?.color || 'var(--today-blue)' }
  function isDone(taskId) { return taskCompletions.some(c => c.task_id === taskId && c.for_date === today) }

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
    <div className="main-view drag-scroll" ref={scrollRef}>
      <div className="main-view-title">Today's Chores</div>
      <div className="card-list">
        {tasks.map(task => {
          const done = isDone(task.id)
          const streak = computeStreak(task.id, taskCompletions, today)
          return (
            <div key={task.id} className="card-row">
              <button
                type="button"
                className={`check-box${done ? ' checked' : ''}`}
                style={done ? { borderColor: personColor(task.person_id), background: personColor(task.person_id) } : undefined}
                disabled={locked}
                onClick={() => onToggle(task.id, today, task.person_id)}
                aria-label={done ? 'Mark not done' : 'Mark done'}
              >
                {done && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                    <path d="M5 13l4 4L19 7" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
              <div className="card-row-main">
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
                  <div className={`card-row-title${done ? ' done' : ''}`} onClick={() => startEdit(task)}>
                    {task.title}
                  </div>
                )}
                <div className="card-row-sub">{RECURRENCE_LABEL[task.recurrence] || task.recurrence}</div>
              </div>
              {streak > 0 && (
                <div className="streak-badge">
                  <svg width="14" height="14" viewBox="0 0 24 24" className="flame-icon">
                    <path d="M12 2c1 3-2 4-2 7a4 4 0 108 0c0-1 1-2 1-2 2 3 1 8-3 10-5 2-9-1-9-6 0-4 3-6 5-9z" fill="#E27A3F" />
                  </svg>
                  <span>{streak}</span>
                </div>
              )}
              <div className="card-row-avatar" style={{ background: personColor(task.person_id) }}>
                {personName(task.person_id)[0]}
              </div>
              {!locked && (
                <button className="task-delete" aria-label="Delete chore" onClick={() => onDelete(task.id)}>×</button>
              )}
            </div>
          )
        })}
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
  )
}
