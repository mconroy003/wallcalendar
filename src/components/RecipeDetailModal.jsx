import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

export default function RecipeDetailModal({ recipe, mealTitle, onClose, onAddToGrocery, onRemoveFromDay, onDeleteRecipe, locked }) {
  const [checked, setChecked] = useState(() => new Set(recipe ? recipe.ingredients.map((_, i) => i) : []))
  const scrollRef = useDragScroll('y')

  function toggle(i) {
    setChecked(prev => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }

  function addChecked() {
    onAddToGrocery(recipe.ingredients.filter((_, i) => checked.has(i)))
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          <p className="modal-title">{recipe ? recipe.title : mealTitle}</p>

          {recipe ? (
            <>
              {recipe.servings && <p className="field-label">Serves {recipe.servings}</p>}
              {recipe.source_url && (
                <p className="field-label">
                  <a href={recipe.source_url} target="_blank" rel="noreferrer" style={{ color: 'var(--today-blue)' }}>
                    View original recipe
                  </a>
                </p>
              )}

              <label className="field-label" style={{ marginTop: 8 }}>Ingredients</label>
              <div className="card-list">
                {recipe.ingredients.map((ing, i) => (
                  <div key={i} className="card-row" onClick={() => toggle(i)}>
                    <button
                      type="button"
                      className={`check-box${checked.has(i) ? ' checked' : ''}`}
                      aria-label={checked.has(i) ? 'Uncheck' : 'Check'}
                    >
                      {checked.has(i) && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                          <path d="M5 13l4 4L19 7" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                    <div className="card-row-title">{ing}</div>
                  </div>
                ))}
              </div>

              {recipe.instructions && (
                <>
                  <label className="field-label" style={{ marginTop: 16 }}>Instructions</label>
                  <p style={{ whiteSpace: 'pre-wrap', fontSize: 14, color: 'var(--text)', lineHeight: 1.5 }}>
                    {recipe.instructions}
                  </p>
                </>
              )}

              {!locked && (
                <button className="btn danger" style={{ width: '100%', marginTop: 16 }} onClick={onDeleteRecipe}>
                  Delete this recipe
                </button>
              )}
            </>
          ) : (
            <p className="field-label">No recipe attached to this meal.</p>
          )}
        </div>
        <div className="modal-actions">
          {!locked && <button className="btn danger" onClick={onRemoveFromDay}>Remove from this day</button>}
          <button className="btn" onClick={onClose}>Close</button>
          {recipe && recipe.ingredients.length > 0 && !locked && (
            <button className="btn primary" onClick={addChecked} disabled={checked.size === 0}>
              Add checked to grocery list
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
