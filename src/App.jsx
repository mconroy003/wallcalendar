import { useState, useMemo } from 'react'
import './App.css'
import { useCalendarData } from './hooks/useCalendarData'
import ViewSwitcher from './components/ViewSwitcher'
import PersonLegend from './components/PersonLegend'
import WeekView from './components/WeekView'
import ScheduleView from './components/ScheduleView'
import TasksPanel from './components/TasksPanel'
import ListsPanel from './components/ListsPanel'
import SettingsPanel from './components/SettingsPanel'
import SharePanel from './components/SharePanel'
import WeatherStrip from './components/WeatherStrip'
import SleepOverlay from './components/SleepOverlay'
import SignIn from './components/SignIn'
import EventEditor from './components/EventEditor'
import { useAuth } from './hooks/useAuth'
import { useSettings, hashPin } from './hooks/useSettings'
import { useSleepMode } from './hooks/useSleepMode'
import { useKeyboardAvoidance } from './hooks/useKeyboardAvoidance'

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function buildMonthMatrix(year, month) {
  const firstOfMonth = new Date(year, month, 1)
  const startOffset = (firstOfMonth.getDay() + 6) % 7
  const gridStart = new Date(year, month, 1 - startOffset)
  const cells = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart)
    d.setDate(gridStart.getDate() + i)
    cells.push(d)
  }
  return cells
}

function personColor(people, personId) {
  return people.find(p => p.id === personId)?.color || '#70757a'
}

export default function App() {
  const today = new Date()
  const { checking, needsSignIn } = useAuth()
  const {
    people, events, tasks, taskCompletions, lists, demoMode,
    sources, addEvent, updateEvent, deleteEvent,
    toggleTaskCompletion, addTask, updateTask, deleteTask,
    toggleListItem, addListItem, updateListItem, deleteListItem,
    addPerson, updatePerson, deletePerson,
  } = useCalendarData()
  const { settings, save: saveSettings } = useSettings()
  const asleep = useSleepMode(settings.sleep_start, settings.sleep_end)
  useKeyboardAvoidance()

  const [view, setView] = useState('month')
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())
  const [weekAnchor] = useState(today)
  const [selectedDay, setSelectedDay] = useState(null)
  const [editingEvent, setEditingEvent] = useState(null)
  const [activePanel, setActivePanel] = useState(null) // 'tasks' | 'lists' | 'settings'
  const [locked, setLocked] = useState(false)

  const cells = useMemo(() => buildMonthMatrix(viewYear, viewMonth), [viewYear, viewMonth])

  const weekDays = useMemo(() => {
    const startOffset = (weekAnchor.getDay() + 6) % 7
    const start = new Date(weekAnchor)
    start.setDate(start.getDate() - startOffset)
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    })
  }, [weekAnchor])

  function goToMonth(delta) {
    let m = viewMonth + delta, y = viewYear
    if (m < 0) { m = 11; y -= 1 }
    if (m > 11) { m = 0; y += 1 }
    setViewMonth(m); setViewYear(y)
  }

  function goToday() {
    setViewMonth(today.getMonth()); setViewYear(today.getFullYear())
  }

  function isSameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  }

  function openAdd(day) {
    if (locked) return
    setEditingEvent(null)
    setSelectedDay(day)
  }

  function openEvent(event, e) {
    e?.stopPropagation()
    if (locked) return
    setEditingEvent(event)
    setSelectedDay(new Date(event.start_time))
  }

  function closeEditor() {
    setSelectedDay(null)
    setEditingEvent(null)
  }

  // Events from a source we can't write back to are viewable but not editable
  // here -- they belong to whoever owns that calendar.
  function isReadOnly(event) {
    if (!event?.source_id) return false
    const source = sources.find(s => s.id === event.source_id)
    return source ? !source.writable : false
  }

  async function handleSave(payload) {
    if (payload.id) {
      await updateEvent(payload)
    } else {
      await addEvent(payload)
    }
    closeEditor()
  }

  async function handleDelete(event) {
    await deleteEvent(event)
    closeEditor()
  }


  if (checking) {
    return <div className="signin-screen"><div className="signin-card">Loading…</div></div>
  }

  if (needsSignIn) {
    return <SignIn />
  }

  return (
    <div className="board">
      <div className="header">
        <div className="header-left">
          {view === 'month' ? (
            <>
              <span className="month-name">{MONTH_NAMES[viewMonth]}</span>
              <span className="month-year">{viewYear}</span>
            </>
          ) : (
            <>
              <span className="month-name">{MONTH_NAMES[today.getMonth()]}</span>
              <span className="month-year">{today.getFullYear()}</span>
            </>
          )}
          {demoMode && <span className="demo-badge">Demo data — connect Supabase</span>}
        </div>
        <ViewSwitcher view={view} onChange={setView} />
        <div className="header-nav">
          {view === 'month' && (
            <>
              <button className="nav-btn" onClick={() => goToMonth(-1)} aria-label="Previous month">‹</button>
              <button className="today-btn" onClick={goToday}>Today</button>
              <button className="nav-btn" onClick={() => goToMonth(1)} aria-label="Next month">›</button>
            </>
          )}
          <button className="nav-btn" onClick={() => setActivePanel('tasks')} aria-label="Chores">✓</button>
          <button className="nav-btn" onClick={() => setActivePanel('lists')} aria-label="Lists">≡</button>
          <button className="nav-btn" onClick={() => setActivePanel('share')} aria-label="Share access">⇪</button>
          <button className="nav-btn" onClick={() => setActivePanel('settings')} aria-label="Settings">⚙</button>
          <button className="add-btn" onClick={() => openAdd(today)} aria-label="Add event">+</button>
        </div>
      </div>

      <PersonLegend people={people} />
      <WeatherStrip lat={settings.weather_lat} lon={settings.weather_lon} />

      {view === 'month' && (
        <>
          <div className="weekday-row">
            {WEEKDAYS.map(w => <div key={w} className="weekday">{w}</div>)}
          </div>
          <div className="grid">
            {cells.map((d, i) => {
              const key = dateKey(d)
              const dayEvents = events.filter(e => dateKey(new Date(e.start_time)) === key)
              const otherMonth = d.getMonth() !== viewMonth
              const isToday = isSameDay(d, today)
              const visible = dayEvents.slice(0, 2)
              const overflow = dayEvents.length - visible.length

              return (
                <div
                  key={i}
                  className={`day-cell${otherMonth ? ' other-month' : ''}${isToday ? ' today' : ''}`}
                  onClick={() => openAdd(d)}
                >
                  <div className="day-number">{d.getDate()}</div>
                  {visible.map(ev => (
                    <div
                      key={ev.id}
                      className="event-chip"
                      style={{ background: personColor(people, ev.person_id) }}
                      onClick={(e) => openEvent(ev, e)}
                    >
                      {ev.title}
                    </div>
                  ))}
                  {overflow > 0 && <div className="event-more">+{overflow} more</div>}
                </div>
              )
            })}
          </div>
        </>
      )}

      {view === 'week' && (
        <WeekView days={weekDays} events={events} people={people} onDayTap={openAdd} onEventTap={openEvent} />
      )}

      {view === 'day' && (
        <WeekView days={[today]} events={events} people={people} onDayTap={openAdd} onEventTap={openEvent} />
      )}

      {view === 'schedule' && (
        <ScheduleView events={events} people={people} onEventTap={openEvent} />
      )}

      {selectedDay && (
        <EventEditor
          event={editingEvent}
          day={selectedDay}
          people={people}
          readOnly={isReadOnly(editingEvent)}
          onCancel={closeEditor}
          onSave={handleSave}
          onDelete={handleDelete}
        />
      )}

      {activePanel === 'tasks' && (
        <TasksPanel
          tasks={tasks} people={people} taskCompletions={taskCompletions}
          onToggle={toggleTaskCompletion}
          onAdd={addTask}
          onRename={(id, title) => updateTask(id, { title })}
          onDelete={deleteTask}
          onClose={() => setActivePanel(null)} locked={locked}
        />
      )}
      {activePanel === 'lists' && (
        <ListsPanel
          lists={lists} onToggleItem={toggleListItem} onAddItem={addListItem}
          onRenameItem={(id, text) => updateListItem(id, { text })}
          onDeleteItem={deleteListItem}
          onClose={() => setActivePanel(null)} locked={locked}
        />
      )}
      {activePanel === 'settings' && (
        <SettingsPanel
          settings={settings}
          onSave={saveSettings}
          locked={locked}
          onLock={() => { setActivePanel(null); setLocked(true) }}
          onUnlock={async (entered) => {
            const match = (await hashPin(entered)) === settings.parental_pin_hash
            if (match) { setLocked(false); setActivePanel(null) }
            return match
          }}
          onClose={() => setActivePanel(null)}
          people={people}
          onAddPerson={addPerson}
          onUpdatePerson={updatePerson}
          onDeletePerson={deletePerson}
        />
      )}
      {activePanel === 'share' && (
        <SharePanel onClose={() => setActivePanel(null)} />
      )}

      {asleep && <SleepOverlay />}
    </div>
  )
}

