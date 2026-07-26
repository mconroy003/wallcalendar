import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'
import { guessGroceryCategory } from '../lib/groceryCategories'

const CATEGORY_ORDER = ['Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Pantry', 'Household', 'Other']

function groupByCategory(items) {
  const groups = {}
  for (const item of items) {
    const cat = item.category || 'Other'
    ;(groups[cat] = groups[cat] || []).push(item)
  }
  const known = CATEGORY_ORDER.filter(c => groups[c])
  const extra = Object.keys(groups).filter(c => !CATEGORY_ORDER.includes(c))
  return [...known, ...extra].map(cat => ({ cat, items: groups[cat] }))
}

export default function GroceryView({ lists, onToggleItem, onAddItem, onRenameItem, onSetCategory, onDeleteItem, locked }) {
  const [drafts, setDrafts] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  // Which item's category-picker chip row is expanded -- only one at a time.
  const [categoryPickerId, setCategoryPickerId] = useState(null)
  const scrollRef = useDragScroll('y')

  function submit(listId) {
    const text = (drafts[listId] || '').trim()
    if (!text) return
    onAddItem(listId, text, guessGroceryCategory(text))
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
  function pickCategory(itemId, category) {
    onSetCategory(itemId, category)
    setCategoryPickerId(null)
  }

  return (
    <div className="main-view drag-scroll" ref={scrollRef}>
      {lists.map(list => {
        const groups = groupByCategory(list.items)
        return (
          <div key={list.id} className="list-block">
            {lists.length > 1 && <div className="list-block-title">{list.name}</div>}
            {groups.map(g => (
              <div key={g.cat} className="grocery-group">
                <div className="grocery-category">{g.cat}</div>
                <div className="card-list">
                  {g.items.map(item => (
                    <div key={item.id}>
                      <div className="card-row">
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
                        <button
                          type="button"
                          className="grocery-category-tag"
                          disabled={locked}
                          onClick={() => setCategoryPickerId(categoryPickerId === item.id ? null : item.id)}
                        >
                          {item.category || 'Other'}
                        </button>
                        {!locked && (
                          <button className="task-delete" aria-label="Delete item" onClick={() => onDeleteItem(item.id)}>×</button>
                        )}
                      </div>
                      {categoryPickerId === item.id && (
                        <div className="who-row grocery-category-picker">
                          {CATEGORY_ORDER.map(cat => (
                            <button
                              key={cat}
                              type="button"
                              className={`who-chip ${(item.category || 'Other') === cat ? 'selected' : ''}`}
                              onClick={() => pickCategory(item.id, cat)}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {list.items.length === 0 && <div className="week-col-empty">Grocery list is empty</div>}
            {!locked && (
              <div className="list-add-row">
                <input
                  className="field"
                  autoComplete="off"
                  style={{ marginBottom: 0 }}
                  placeholder="Add grocery item…"
                  value={drafts[list.id] || ''}
                  onChange={e => setDrafts(prev => ({ ...prev, [list.id]: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && submit(list.id)}
                />
                <button className="btn primary" onClick={() => submit(list.id)}>Add</button>
              </div>
            )}
          </div>
        )
      })}
      {lists.length === 0 && <div className="week-col-empty">No grocery lists yet</div>}
    </div>
  )
}
