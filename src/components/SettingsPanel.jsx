import { useState } from 'react'
import { hashPin } from '../hooks/useSettings'
import { useDragScroll } from '../hooks/useDragScroll'

const PERSON_COLORS = ['#1a73e8', '#33b679', '#8e24aa', '#e67c73', '#f4511e', '#009688']

export default function SettingsPanel({
  settings, onSave, locked, onLock, onUnlock, onClose,
  people, onAddPerson, onUpdatePerson, onDeletePerson,
  stores, onAddStore, onUpdateStore, onDeleteStore,
}) {
  const scrollRef = useDragScroll('y')
  const [pinInput, setPinInput] = useState('')
  const [newPin, setNewPin] = useState('')
  const [status, setStatus] = useState(null)
  const [sleepStart, setSleepStart] = useState(settings.sleep_start?.slice(0, 5) || '')
  const [sleepEnd, setSleepEnd] = useState(settings.sleep_end?.slice(0, 5) || '')
  const [lat, setLat] = useState(settings.weather_lat ?? '')
  const [lon, setLon] = useState(settings.weather_lon ?? '')
  const [editingPersonId, setEditingPersonId] = useState(null)
  const [editPersonName, setEditPersonName] = useState('')
  const [newPersonName, setNewPersonName] = useState('')
  const [newPersonColor, setNewPersonColor] = useState(PERSON_COLORS[0])
  const [editingStoreId, setEditingStoreId] = useState(null)
  const [editStoreName, setEditStoreName] = useState('')
  const [newStoreName, setNewStoreName] = useState('')

  function startPersonEdit(person) {
    if (locked) return
    setEditingPersonId(person.id)
    setEditPersonName(person.name)
  }

  function commitPersonEdit() {
    const text = editPersonName.trim()
    if (text) onUpdatePerson(editingPersonId, { name: text })
    setEditingPersonId(null)
  }

  function submitAddPerson() {
    const text = newPersonName.trim()
    if (!text) return
    onAddPerson({ name: text, color: newPersonColor })
    setNewPersonName('')
    setNewPersonColor(PERSON_COLORS[(people.length + 1) % PERSON_COLORS.length])
  }

  function startStoreEdit(store) {
    if (locked) return
    setEditingStoreId(store.id)
    setEditStoreName(store.name)
  }

  function commitStoreEdit() {
    const text = editStoreName.trim()
    if (text) onUpdateStore(editingStoreId, { name: text })
    setEditingStoreId(null)
  }

  function submitAddStore() {
    const text = newStoreName.trim()
    if (!text) return
    onAddStore(text)
    setNewStoreName('')
  }

  async function savePin() {
    if (!newPin.trim()) return
    await onSave({ parental_pin_hash: await hashPin(newPin.trim()) })
    setNewPin('')
    setStatus('PIN saved')
  }

  async function tryUnlock() {
    const ok = await onUnlock(pinInput.trim())
    if (!ok) setStatus('That PIN did not match')
    setPinInput('')
  }

  async function saveSleep() {
    await onSave({
      sleep_start: sleepStart ? `${sleepStart}:00` : null,
      sleep_end: sleepEnd ? `${sleepEnd}:00` : null,
    })
    setStatus('Sleep schedule saved')
  }

  async function saveLocation() {
    await onSave({
      weather_lat: lat === '' ? null : Number(lat),
      weather_lon: lon === '' ? null : Number(lon),
    })
    setStatus('Weather location saved')
  }

  return (
    <div className="side-panel-backdrop" onClick={onClose}>
      <div className="side-panel drag-scroll" ref={scrollRef} onClick={e => e.stopPropagation()}>
        <div className="side-panel-header">
          <h2 className="side-panel-title">Settings</h2>
          <button className="btn" onClick={onClose}>Close</button>
        </div>

        <div className="list-block">
          <div className="list-block-title">Parental lock</div>
          {locked ? (
            <>
              <p className="field-label">Enter your PIN to unlock editing.</p>
              <input
                className="field" type="password" inputMode="numeric"
                value={pinInput} onChange={e => setPinInput(e.target.value)} placeholder="PIN"
              />
              <button className="btn primary" onClick={tryUnlock}>Unlock</button>
            </>
          ) : (
            <>
              <p className="field-label">
                Locking blocks adding, editing, and checking things off until the PIN is entered.
              </p>
              <input
                className="field" type="password" inputMode="numeric"
                value={newPin} onChange={e => setNewPin(e.target.value)}
                placeholder={settings.parental_pin_hash ? 'Change PIN' : 'Choose a PIN'}
              />
              <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
                <button className="btn" onClick={savePin}>Save PIN</button>
                <button
                  className="btn primary"
                  onClick={onLock}
                  disabled={!settings.parental_pin_hash}
                >
                  Lock now
                </button>
              </div>
              {!settings.parental_pin_hash && (
                <p className="field-label" style={{ marginTop: 8 }}>Set a PIN before locking.</p>
              )}
            </>
          )}
        </div>

        <div className="list-block">
          <div className="list-block-title">People</div>
          <p className="field-label">Names and colors used across the calendar, chores, and lists.</p>
          <div className="task-list">
            {people.map(p => (
              <div key={p.id} className="task-row">
                <input
                  type="color" className="person-color-input"
                  value={p.color} disabled={locked}
                  onChange={e => onUpdatePerson(p.id, { color: e.target.value })}
                  aria-label={`${p.name}'s color`}
                />
                {editingPersonId === p.id ? (
                  <input
                    className="field task-inline-edit" autoComplete="off"
                    value={editPersonName} autoFocus
                    onChange={e => setEditPersonName(e.target.value)}
                    onBlur={commitPersonEdit}
                    onKeyDown={e => e.key === 'Enter' && commitPersonEdit()}
                  />
                ) : (
                  <span className="task-title" onClick={() => startPersonEdit(p)}>{p.name}</span>
                )}
                {!locked && (
                  <button
                    className="task-delete"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => onDeletePerson(p.id)}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {people.length === 0 && <div className="week-col-empty">No one added yet</div>}
          </div>
          {!locked && (
            <div className="list-add-row list-add-row-stacked">
              <input
                className="field" autoComplete="off" placeholder="Name"
                value={newPersonName}
                onChange={e => setNewPersonName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submitAddPerson()}
              />
              <div className="color-row">
                {PERSON_COLORS.map(c => (
                  <button
                    key={c} type="button"
                    className={`color-dot ${newPersonColor === c ? 'selected' : ''}`}
                    style={{ background: c }}
                    onClick={() => setNewPersonColor(c)}
                    aria-label={c}
                  />
                ))}
              </div>
              <button className="btn primary" onClick={submitAddPerson}>Add person</button>
            </div>
          )}
        </div>

        <div className="list-block">
          <div className="list-block-title">Grocery stores</div>
          <p className="field-label">
            Assign a store to grocery items so the list can be grouped by store.
          </p>
          <div className="task-list">
            {stores.map(s => (
              <div key={s.id} className="task-row">
                {editingStoreId === s.id ? (
                  <input
                    className="field task-inline-edit" autoComplete="off"
                    value={editStoreName} autoFocus
                    onChange={e => setEditStoreName(e.target.value)}
                    onBlur={commitStoreEdit}
                    onKeyDown={e => e.key === 'Enter' && commitStoreEdit()}
                  />
                ) : (
                  <span className="task-title" onClick={() => startStoreEdit(s)}>{s.name}</span>
                )}
                {!locked && (
                  <button
                    className="task-delete"
                    aria-label={`Remove ${s.name}`}
                    onClick={() => onDeleteStore(s.id)}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {stores.length === 0 && <div className="week-col-empty">No stores added yet</div>}
          </div>
          {!locked && (
            <div className="list-add-row">
              <input
                className="field" autoComplete="off" placeholder="Store name" style={{ marginBottom: 0 }}
                value={newStoreName}
                onChange={e => setNewStoreName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submitAddStore()}
              />
              <button className="btn primary" onClick={submitAddStore}>Add</button>
            </div>
          )}
        </div>

        <div className="list-block">
          <div className="list-block-title">Sleep mode</div>
          <p className="field-label">The screen dims between these times and wakes on touch.</p>
          <label className="field-label">Sleeps at</label>
          <input className="field" type="time" value={sleepStart} onChange={e => setSleepStart(e.target.value)} />
          <label className="field-label">Wakes at</label>
          <input className="field" type="time" value={sleepEnd} onChange={e => setSleepEnd(e.target.value)} />
          <button className="btn" onClick={saveSleep}>Save schedule</button>
        </div>

        <div className="list-block">
          <div className="list-block-title">Tabs</div>
          <label className="checkbox-row">
            <input
              type="checkbox" checked={settings.chores_enabled ?? true} disabled={locked}
              onChange={e => onSave({ chores_enabled: e.target.checked })}
            />
            <span>Show Chores tab</span>
          </label>
        </div>

        <div className="list-block">
          <div className="list-block-title">Weather location</div>
          <label className="field-label">Latitude</label>
          <input className="field" inputMode="decimal" value={lat} onChange={e => setLat(e.target.value)} />
          <label className="field-label">Longitude</label>
          <input className="field" inputMode="decimal" value={lon} onChange={e => setLon(e.target.value)} />
          <button className="btn" onClick={saveLocation}>Save location</button>
        </div>

        {status && <p className="field-label">{status}</p>}
      </div>
    </div>
  )
}
