import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const MEAL_LABELS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' }

export default function AssignMealModal({ day, mealType, recipes, onClose, onAssign, onImport }) {
  const [quickTitle, setQuickTitle] = useState('')
  const scrollRef = useDragScroll('y')

  function submitQuick() {
    const text = quickTitle.trim()
    if (!text) return
    onAssign({ title: text })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          <p className="modal-title">
            {MEAL_LABELS[mealType] || mealType} — {day.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
          </p>

          <label className="field-label" htmlFor="meal-quick">Quick meal name</label>
          <div className="time-row">
            <input
              id="meal-quick" className="field" autoComplete="off" style={{ flex: 1 }}
              value={quickTitle} onChange={e => setQuickTitle(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitQuick()}
              placeholder="Leftovers, takeout, etc."
            />
            <button className="btn primary" onClick={submitQuick}>Add</button>
          </div>

          {recipes.length > 0 && (
            <>
              <label className="field-label" style={{ marginTop: 16 }}>Or choose a saved recipe</label>
              <div className="card-list">
                {recipes.map(r => (
                  <div key={r.id} className="card-row" onClick={() => onAssign({ recipe_id: r.id })}>
                    <div className="card-row-main">
                      <div className="card-row-title">{r.title}</div>
                      {r.servings && <div className="card-row-sub">Serves {r.servings}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <button className="btn" style={{ marginTop: 16, width: '100%' }} onClick={onImport}>
            + Import a new recipe
          </button>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
