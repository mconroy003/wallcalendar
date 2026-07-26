import { Fragment } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'

const MEAL_TYPES = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
]

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export default function MealPlanView({ days, mealPlan, recipes, onSlotTap, onEntryTap, locked }) {
  const scrollRef = useDragScroll('y')
  const today = new Date()

  return (
    <div className="meal-grid-view">
      <div className="meal-grid drag-scroll" ref={scrollRef} style={{ gridTemplateColumns: `72px repeat(${days.length}, 1fr)` }}>
        <div className="meal-grid-corner" />
        {days.map(day => (
          <div key={day.toISOString()} className={`week-col-header${isSameDay(day, today) ? ' today' : ''}`}>
            <span className="week-col-dow">{day.toLocaleDateString([], { weekday: 'short' })}</span>
            <span className="week-col-date">{day.getDate()}</span>
          </div>
        ))}

        {MEAL_TYPES.map(mt => (
          <Fragment key={mt.id}>
            <div className="meal-grid-row-label">{mt.label}</div>
            {days.map(day => {
              const key = dateKey(day)
              const entries = mealPlan.filter(m => m.for_date === key && m.meal_type === mt.id)
              return (
                <div
                  key={day.toISOString()}
                  className="meal-grid-cell"
                  onClick={() => !locked && onSlotTap(day, mt.id)}
                >
                  {entries.map(entry => {
                    const recipe = entry.recipe_id ? recipes.find(r => r.id === entry.recipe_id) : null
                    return (
                      <div
                        key={entry.id}
                        className="meal-chip"
                        onClick={e => { e.stopPropagation(); onEntryTap(entry, recipe) }}
                      >
                        {recipe ? recipe.title : entry.title}
                      </div>
                    )
                  })}
                  {entries.length === 0 && !locked && <span className="meal-grid-add">+</span>}
                </div>
              )
            })}
          </Fragment>
        ))}
      </div>
    </div>
  )
}
