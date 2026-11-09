import { useState, useEffect, useRef } from 'react'
import DatePicker from './DatePicker'
import TimePicker from './TimePicker'
import { useDragScroll } from '../hooks/useDragScroll'
import { parseRecurrenceRule } from '../lib/recurrence'

const REPEAT_DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const REPEAT_UNIT_WORDS = { DAILY: 'day(s)', WEEKLY: 'week(s)', MONTHLY: 'month(s)', YEARLY: 'year(s)' }

function to12Hour(date) {
  let h = date.getHours() % 12
  if (h === 0) h = 12
  const m = Math.round(date.getMinutes() / 5) * 5
  return { hour: h, minute: m % 60, period: date.getHours() >= 12 ? 'PM' : 'AM' }
}

function apply12Hour(date, t) {
  let h24 = t.hour % 12
  if (t.period === 'PM') h24 += 12
  const next = new Date(date)
  next.setHours(h24, t.minute, 0, 0)
  return next
}

// A plain day (from the month grid, or the header "+" button before any
// slot exists) has no meaningful time-of-day, so it's midnight. A tap on a
// specific hour row in the Day/Week grid carries a real time and should
// seed the pickers with it instead of the generic 9-10am default.
function hasTimeOfDay(d) {
  return d.getHours() !== 0 || d.getMinutes() !== 0
}

// Date-only comparison -- DatePicker values carry a time-of-day component
// that's never meaningful (see its own comment), so straight Date
// comparison would misfire around it.
function isBefore(a, b) {
  return new Date(a.getFullYear(), a.getMonth(), a.getDate())
    < new Date(b.getFullYear(), b.getMonth(), b.getDate())
}

/**
 * Create/edit/delete an event.
 *
 * `event` null means create mode. Passing an existing event switches to edit
 * mode and reveals delete. Events that came from a read-only source can be
 * viewed but not changed here -- they belong to whoever owns that calendar.
 */
export default function EventEditor({ event, day, people, readOnly, onCancel, onSave, onDelete }) {
  const editing = Boolean(event)
  const initialStart = event ? new Date(event.start_time) : day
  const initialEnd = event?.end_time ? new Date(event.end_time) : null

  const [title, setTitle] = useState(event?.title || '')
  const [allDay, setAllDay] = useState(event?.all_day ?? false)
  const [date, setDate] = useState(initialStart)
  // Defaults to the same day as the start -- most events are single-day.
  // Set it later than the start and it's a multi-day event.
  const [endDate, setEndDate] = useState(initialEnd || initialStart)
  const [startTime, setStartTime] = useState(
    event && !event.all_day ? to12Hour(initialStart)
      : hasTimeOfDay(day) ? to12Hour(day)
      : { hour: 9, minute: 0, period: 'AM' }
  )
  const [endTime, setEndTime] = useState(
    initialEnd && !event?.all_day ? to12Hour(initialEnd)
      : (!event && hasTimeOfDay(day)) ? to12Hour(new Date(day.getTime() + 60 * 60 * 1000))
      : { hour: 10, minute: 0, period: 'AM' }
  )
  const [location, setLocation] = useState(event?.location || '')
  const [personId, setPersonId] = useState(event?.person_id ?? people[0]?.id ?? null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const scrollRef = useDragScroll('y')

  // Recurrence: editable on anything we can write, synced or not --
  // icloud_sync.py pushes a series as a real repeating event. The one
  // exception is a single occurrence of an Apple series whose rule the app
  // can't represent (pulled as one row per occurrence, external_uid
  // "<UID>::<occurrence>"): it stands for one date, not a series.
  const isForeignOccurrence = Boolean(event?.external_uid?.includes('::'))
  const canSetRecurrence = !readOnly && !isForeignOccurrence
  // True for any event that's part of a series -- a virtual occurrence, a
  // per-occurrence override, or the master itself -- and therefore needs
  // the this/future/all scope prompt instead of saving/deleting outright.
  const partOfSeries = Boolean(event?.recurrence_master_id || event?.recurrence_rule || event?.recurrence_id)
  const initialRule = parseRecurrenceRule(event?.recurrence_rule)
  const [repeatFreq, setRepeatFreq] = useState(initialRule?.freq || 'NONE')
  const [repeatInterval, setRepeatInterval] = useState(initialRule?.interval || 1)
  const [repeatByDay, setRepeatByDay] = useState(initialRule?.byDay || [initialStart.getDay()])
  const [repeatEndMode, setRepeatEndMode] = useState(initialRule?.until ? 'on' : initialRule?.count ? 'after' : 'never')
  const [repeatUntil, setRepeatUntil] = useState(initialRule?.until || initialStart)
  const [repeatCount, setRepeatCount] = useState(initialRule?.count || 13)
  // Save/delete on a series event needs a this/future/all choice before it
  // can go through -- mirrors the existing confirmingDelete two-step below,
  // just with three destinations instead of one.
  const [scopeStep, setScopeStep] = useState(null) // null | 'save' | 'delete'
  const [pendingPayload, setPendingPayload] = useState(null)

  function toggleByDay(dayIdx) {
    setRepeatByDay(prev => {
      if (prev.includes(dayIdx)) return prev.length > 1 ? prev.filter(d => d !== dayIdx) : prev
      return [...prev, dayIdx].sort((a, b) => a - b)
    })
  }

  function chooseScope(scope) {
    if (scopeStep === 'delete') onDelete(event, scope)
    else onSave(pendingPayload, scope)
    setScopeStep(null)
  }

  // If "Add event" gets tapped before `people` has finished its first load
  // (e.g. right after the kiosk reloads), the default above falls back to
  // null -- Family -- and never catches up once people actually arrives,
  // since useState's initializer only runs once. Pick up the real default
  // as soon as people loads, but only if the person picker hasn't
  // deliberately been touched yet (picking Family on purpose is null too).
  const personTouched = useRef(editing)
  useEffect(() => {
    if (!personTouched.current && personId === null && people.length > 0) {
      setPersonId(people[0].id)
    }
  }, [people])

  function choosePerson(id) {
    personTouched.current = true
    setPersonId(id)
  }

  // Moving the start date past the end date would make an invalid range --
  // drag the end date along with it rather than silently rejecting the tap.
  function changeStartDate(d) {
    setDate(d)
    setEndDate(prev => (isBefore(prev, d) ? d : prev))
  }

  function changeEndDate(d) {
    setEndDate(isBefore(d, date) ? date : d)
  }

  function submit() {
    if (!title.trim()) return

    const start = new Date(date)
    const end = new Date(endDate)

    if (allDay) {
      start.setHours(0, 0, 0, 0)
      end.setHours(23, 59, 0, 0)
    } else {
      const s = apply12Hour(date, startTime)
      let e = apply12Hour(endDate, endTime)
      if (e <= s) e.setDate(e.getDate() + 1) // runs past midnight
      start.setTime(s.getTime())
      end.setTime(e.getTime())
    }

    // `undefined` (canSetRecurrence false, i.e. a synced event) means
    // "don't touch recurrence_rule at all" -- distinct from `null`, which
    // explicitly clears it. See useCalendarData.js's recurrenceRulePatch.
    const recurrence = !canSetRecurrence ? undefined
      : repeatFreq === 'NONE' ? null
      : {
          freq: repeatFreq,
          interval: Math.max(1, repeatInterval || 1),
          byDay: repeatFreq === 'WEEKLY' ? repeatByDay : null,
          until: repeatEndMode === 'on' ? repeatUntil : null,
          count: repeatEndMode === 'after' ? repeatCount : null,
        }

    const payload = {
      id: event?.id,
      recurrence_master_id: event?.recurrence_master_id ?? null,
      recurrence_original_start: event?.recurrence_original_start ?? null,
      title: title.trim(),
      location: location.trim() || null,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      all_day: allDay,
      person_id: personId,
      recurrence,
    }

    if (partOfSeries) {
      setPendingPayload(payload)
      setScopeStep('save')
    } else {
      onSave(payload, 'all')
    }
  }

  const heading = editing
    ? (readOnly ? 'Event details' : 'Edit event')
    : `Add to ${day.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}`

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          <p className="modal-title">{heading}</p>

          {readOnly && (
            <p className="field-label" style={{ marginBottom: 14 }}>
              This came from a calendar you can't write to. Edit it in that calendar instead.
            </p>
          )}

          <label className="field-label" htmlFor="ev-title">Event</label>
          <input
            id="ev-title" className="field" autoComplete="off"
            value={title} onChange={e => setTitle(e.target.value)}
            disabled={readOnly} autoFocus={!editing}
          />

          <label className="checkbox-row">
            <input
              type="checkbox" checked={allDay}
              onChange={e => setAllDay(e.target.checked)} disabled={readOnly}
            />
            <span>All day</span>
          </label>

          <label className="field-label">Starts</label>
          <div className="time-row">
            <div style={{ flex: 1 }}>
              <DatePicker value={date} onChange={changeStartDate} disabled={readOnly} />
            </div>
            {!allDay && (
              <div style={{ flex: 1 }}>
                <TimePicker value={startTime} onChange={setStartTime} disabled={readOnly} />
              </div>
            )}
          </div>

          <label className="field-label">Ends</label>
          <div className="time-row">
            <div style={{ flex: 1 }}>
              <DatePicker value={endDate} onChange={changeEndDate} disabled={readOnly} />
            </div>
            {!allDay && (
              <div style={{ flex: 1 }}>
                <TimePicker value={endTime} onChange={setEndTime} disabled={readOnly} />
              </div>
            )}
          </div>

          {canSetRecurrence && (
            <>
              <label className="field-label" htmlFor="ev-repeat">Repeat</label>
              <select
                id="ev-repeat" className="field"
                value={repeatFreq} onChange={e => setRepeatFreq(e.target.value)}
              >
                <option value="NONE">Does not repeat</option>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
              </select>

              {repeatFreq !== 'NONE' && (
                <>
                  <div className="time-row">
                    <div style={{ flex: 1 }}>
                      <label className="field-label" htmlFor="ev-repeat-interval">Every</label>
                      <input
                        id="ev-repeat-interval" className="field" type="number" min="1" max="365"
                        value={repeatInterval}
                        onChange={e => setRepeatInterval(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      />
                    </div>
                    <div style={{ flex: 2, display: 'flex', alignItems: 'center', paddingTop: 26 }}>
                      <span>{REPEAT_UNIT_WORDS[repeatFreq]}</span>
                    </div>
                  </div>

                  {repeatFreq === 'WEEKLY' && (
                    <div className="who-row">
                      {REPEAT_DAY_LABELS.map((label, i) => (
                        <button
                          type="button" key={i}
                          className={`who-chip ${repeatByDay.includes(i) ? 'selected' : ''}`}
                          onClick={() => toggleByDay(i)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  <label className="field-label">Ends</label>
                  <div className="who-row">
                    <button type="button" className={`who-chip ${repeatEndMode === 'never' ? 'selected' : ''}`} onClick={() => setRepeatEndMode('never')}>Never</button>
                    <button type="button" className={`who-chip ${repeatEndMode === 'on' ? 'selected' : ''}`} onClick={() => setRepeatEndMode('on')}>On date</button>
                    <button type="button" className={`who-chip ${repeatEndMode === 'after' ? 'selected' : ''}`} onClick={() => setRepeatEndMode('after')}>After</button>
                  </div>
                  {repeatEndMode === 'on' && (
                    <div style={{ marginBottom: 16 }}>
                      <DatePicker value={repeatUntil} onChange={setRepeatUntil} />
                    </div>
                  )}
                  {repeatEndMode === 'after' && (
                    <div className="time-row" style={{ alignItems: 'center', marginBottom: 16 }}>
                      <input
                        className="field" style={{ marginBottom: 0 }} type="number" min="1" max="999"
                        value={repeatCount}
                        onChange={e => setRepeatCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      />
                      <span>occurrences</span>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          <label className="field-label" htmlFor="ev-location">Location (optional)</label>
          <input
            id="ev-location" className="field" autoComplete="off"
            value={location} onChange={e => setLocation(e.target.value)} disabled={readOnly}
          />

          {people.length > 0 && (
            <>
              <label className="field-label">Who</label>
              <div className="who-row">
                <button
                  type="button"
                  className={`who-chip ${personId === null ? 'selected' : ''}`}
                  onClick={() => !readOnly && choosePerson(null)}
                >
                  <span className="who-dot" style={{ background: 'var(--today-blue)' }} />
                  Family
                </button>
                {people.map(p => (
                  <button
                    key={p.id} type="button"
                    className={`who-chip ${personId === p.id ? 'selected' : ''}`}
                    onClick={() => !readOnly && choosePerson(p.id)}
                  >
                    <span className="who-dot" style={{ background: p.color }} />
                    {p.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {scopeStep ? (
          <div className="modal-actions scope-actions">
            <span className="field-label" style={{ marginRight: 'auto', marginBottom: 0 }}>
              {scopeStep === 'delete' ? 'Delete which events?' : 'Save changes to which events?'}
            </span>
            <button className="btn" onClick={() => setScopeStep(null)}>Cancel</button>
            <button className="btn" onClick={() => chooseScope('this')}>This event</button>
            <button className="btn" onClick={() => chooseScope('future')}>This &amp; following</button>
            <button className={`btn ${scopeStep === 'delete' ? 'danger-solid' : 'primary'}`} onClick={() => chooseScope('all')}>All events</button>
          </div>
        ) : confirmingDelete ? (
          <div className="modal-actions">
            <span className="field-label" style={{ marginRight: 'auto', marginBottom: 0 }}>
              Delete this event everywhere?
            </span>
            <button className="btn" onClick={() => setConfirmingDelete(false)}>Keep it</button>
            <button className="btn danger-solid" onClick={() => onDelete(event, 'all')}>Delete</button>
          </div>
        ) : (
          <div className="modal-actions">
            {editing && !readOnly && (
              <button className="btn danger" onClick={() => partOfSeries ? setScopeStep('delete') : setConfirmingDelete(true)}>Delete</button>
            )}
            <button className="btn" onClick={onCancel}>{readOnly ? 'Close' : 'Cancel'}</button>
            {!readOnly && (
              <button className="btn primary" onClick={submit}>
                {editing ? 'Save changes' : 'Add event'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
