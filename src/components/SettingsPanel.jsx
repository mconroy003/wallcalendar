import { useState } from 'react'
import { hashPin } from '../hooks/useSettings'
import { useDragScroll } from '../hooks/useDragScroll'

export default function SettingsPanel({ settings, onSave, locked, onLock, onUnlock, onClose }) {
  const scrollRef = useDragScroll('y')
  const [pinInput, setPinInput] = useState('')
  const [newPin, setNewPin] = useState('')
  const [status, setStatus] = useState(null)
  const [sleepStart, setSleepStart] = useState(settings.sleep_start?.slice(0, 5) || '')
  const [sleepEnd, setSleepEnd] = useState(settings.sleep_end?.slice(0, 5) || '')
  const [lat, setLat] = useState(settings.weather_lat ?? '')
  const [lon, setLon] = useState(settings.weather_lon ?? '')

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
          <div className="list-block-title">Sleep mode</div>
          <p className="field-label">The screen dims between these times and wakes on touch.</p>
          <label className="field-label">Sleeps at</label>
          <input className="field" type="time" value={sleepStart} onChange={e => setSleepStart(e.target.value)} />
          <label className="field-label">Wakes at</label>
          <input className="field" type="time" value={sleepEnd} onChange={e => setSleepEnd(e.target.value)} />
          <button className="btn" onClick={saveSleep}>Save schedule</button>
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
