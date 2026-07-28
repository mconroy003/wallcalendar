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
  return [...known, ...extra].map(cat => ({ key: cat, label: cat, items: groups[cat] }))
}

function groupByStore(items, stores) {
  const groups = {}
  for (const item of items) {
    const key = item.store_id || 'none'
    ;(groups[key] = groups[key] || []).push(item)
  }
  const order = [...stores.map(s => s.id), 'none']
  return order.filter(key => groups[key]).map(key => ({
    key,
    label: key === 'none' ? 'No Store' : (stores.find(s => s.id === key)?.name || 'No Store'),
    items: groups[key],
  }))
}

export default function GroceryView({ lists, onToggleItem, onAddItem, onRenameItem, onSetCategory, onSetStore, onDeleteItem, stores, onAddStore, locked }) {
  const [drafts, setDrafts] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  // Which item's picker chip row is expanded -- only one at a time, shared
  // between the category and store pickers since only one can be open.
  const [pickerId, setPickerId] = useState(null)
  const [pickerKind, setPickerKind] = useState(null)
  const [newStoreName, setNewStoreName] = useState('')
  const [groupMode, setGroupMode] = useState('category')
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
  function openPicker(itemId, kind) {
    const closing = pickerId === itemId && pickerKind === kind
    setPickerId(closing ? null : itemId)
    setPickerKind(closing ? null : kind)
    setNewStoreName('')
  }
  function pickCategory(itemId, category) {
    onSetCategory(itemId, category)
    setPickerId(null)
  }
  function pickStore(itemId, storeId) {
    onSetStore(itemId, storeId)
    setPickerId(null)
  }
  function submitNewStore(itemId) {
    const text = newStoreName.trim()
    if (!text) return
    onAddStore(text)
    setNewStoreName('')
    // The new store's row will show up once it comes back over Realtime --
    // nothing to select here yet since we don't have its id back.
  }

  return (
    <div className="main-view drag-scroll" ref={scrollRef}>
      <div className="grocery-group-toggle">
        <button
          type="button"
          className={`who-chip ${groupMode === 'category' ? 'selected' : ''}`}
          onClick={() => setGroupMode('category')}
        >
          By Category
        </button>
        <button
          type="button"
          className={`who-chip ${groupMode === 'store' ? 'selected' : ''}`}
          onClick={() => setGroupMode('store')}
        >
          By Store
        </button>
      </div>
      {lists.map(list => {
        const groups = groupMode === 'store' ? groupByStore(list.items, stores) : groupByCategory(list.items)
        return (
          <div key={list.id} className="list-block">
            {lists.length > 1 && <div className="list-block-title">{list.name}</div>}
            {groups.map(g => (
              <div key={g.key} className="grocery-group">
                <div className="grocery-category">{g.label}</div>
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
                          onClick={() => openPicker(item.id, 'store')}
                        >
                          {stores.find(s => s.id === item.store_id)?.name || 'No store'}
                        </button>
                        <button
                          type="button"
                          className="grocery-category-tag"
                          disabled={locked}
                          onClick={() => openPicker(item.id, 'category')}
                        >
                          {item.category || 'Other'}
                        </button>
                        {!locked && (
                          <button className="task-delete" aria-label="Delete item" onClick={() => onDeleteItem(item.id)}>×</button>
                        )}
                      </div>
                      {pickerId === item.id && pickerKind === 'category' && (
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
                      {pickerId === item.id && pickerKind === 'store' && (
                        <div className="who-row grocery-category-picker">
                          <button
                            type="button"
                            className={`who-chip ${!item.store_id ? 'selected' : ''}`}
                            onClick={() => pickStore(item.id, null)}
                          >
                            No store
                          </button>
                          {stores.map(s => (
                            <button
                              key={s.id}
                              type="button"
                              className={`who-chip ${item.store_id === s.id ? 'selected' : ''}`}
                              onClick={() => pickStore(item.id, s.id)}
                            >
                              {s.name}
                            </button>
                          ))}
                          <input
                            className="field grocery-new-store-input"
                            autoComplete="off"
                            placeholder="+ Add store…"
                            value={newStoreName}
                            onChange={e => setNewStoreName(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && submitNewStore(item.id)}
                          />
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
