import { useState, useMemo, useEffect } from 'react'
import './App.css'
import { useCalendarData } from './hooks/useCalendarData'
import ViewSwitcher from './components/ViewSwitcher'
import PersonFilter from './components/PersonFilter'
import WeatherPill from './components/WeatherPill'
import WeekView from './components/WeekView'
import ScheduleView from './components/ScheduleView'
import ChoresView from './components/ChoresView'
import TodoView from './components/TodoView'
import GroceryView from './components/GroceryView'
import MealPlanView from './components/MealPlanView'
import AssignMealModal from './components/AssignMealModal'
import RecipeImportModal from './components/RecipeImportModal'
import RecipeDetailModal from './components/RecipeDetailModal'
import ProjectsView from './components/ProjectsView'
import TripsView from './components/TripsView'
import WeatherView from './components/WeatherView'
import SettingsPanel from './components/SettingsPanel'
import SharePanel from './components/SharePanel'
import SleepOverlay from './components/SleepOverlay'
import SignIn from './components/SignIn'
import EventEditor from './components/EventEditor'
import { useAuth } from './hooks/useAuth'
import { useSettings, hashPin } from './hooks/useSettings'
import { useSleepMode } from './hooks/useSleepMode'
import { useKeyboardAvoidance } from './hooks/useKeyboardAvoidance'
import { useTheme } from './hooks/useTheme'

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Multi-day events (a vacation, a trip) need to show up on every day they
// span, not just their start day -- dateKey's YYYY-MM-DD strings sort
// lexicographically the same as chronologically, so plain string
// comparison works here.
function eventOverlapsDay(event, day) {
  const key = dateKey(day)
  const startKey = dateKey(new Date(event.start_time))
  const endKey = event.end_time ? dateKey(new Date(event.end_time)) : startKey
  return key >= startKey && key <= endKey
}

function weekRangeLabel(days) {
  const start = days[0], end = days[days.length - 1]
  const startStr = start.toLocaleDateString([], { month: 'short', day: 'numeric' })
  const endStr = start.getMonth() === end.getMonth()
    ? end.toLocaleDateString([], { day: 'numeric' })
    : end.toLocaleDateString([], { month: 'short', day: 'numeric' })
  return `${startStr} – ${endStr}, ${end.getFullYear()}`
}

// How many stacked event rows a month cell shows before collapsing the
// rest into "+N more". Measured directly against the kiosk's actual cell
// height: day-number (24px) plus one full chip (20px) plus the gaps
// between them is already ~47 of the ~54px a cell has to work with once
// its own padding is subtracted -- a second real chip doesn't fit without
// getting clipped by the cell's overflow:hidden, so this stays at 1 and
// anything beyond that goes to "+N more" instead of a half-cut-off chip.
const MAX_MONTH_LANES = 1

// Greedy interval packing (same idea as WeekView's layoutColumns, just one
// axis: days within a single week-row instead of minutes within a day) so
// a multi-day event gets the same lane on every day it touches -- that's
// what makes it read as one continuous bar instead of separate per-day
// chips that happen to be the same color.
function assignWeekLanes(weekDays, events) {
  const items = []
  for (const ev of events) {
    let startIdx = -1, endIdx = -1
    for (let i = 0; i < 7; i++) {
      if (eventOverlapsDay(ev, weekDays[i])) {
        if (startIdx === -1) startIdx = i
        endIdx = i
      }
    }
    if (startIdx !== -1) items.push({ ev, startIdx, endIdx })
  }
  // Earliest start first -- this greedy lane-packing only reuses a lane
  // once its current occupant's end is behind the new item's start, which
  // only means anything if items are processed in chronological order.
  // Sorting by duration first (as this used to) could process a later,
  // longer event before an earlier, shorter one that doesn't even overlap
  // it, permanently "reserving" a low lane from the start of the week and
  // pushing the earlier event into a higher lane for no reason -- e.g. a
  // Tuesday one-day event bumped down because a Thursday three-day trip
  // happened to be looked at first. Longest-first only matters as a
  // tiebreak when two events start the same day.
  items.sort((a, b) => a.startIdx - b.startIdx || (b.endIdx - b.startIdx) - (a.endIdx - a.startIdx))

  const laneEnds = []
  const placed = []
  for (const item of items) {
    let lane = laneEnds.findIndex(end => end < item.startIdx)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(item.endIdx) }
    else laneEnds[lane] = item.endIdx
    placed.push({ ...item, lane })
  }
  return placed
}

function buildMonthMatrix(year, month) {
  const firstOfMonth = new Date(year, month, 1)
  const startOffset = firstOfMonth.getDay()
  const gridStart = new Date(year, month, 1 - startOffset)
  const cells = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart)
    d.setDate(gridStart.getDate() + i)
    cells.push(d)
  }
  return cells
}

// Shared events (person_id null, i.e. "Family"/everyone) always show
// regardless of who's selected in the header filter.
function personColor(people, personId) {
  if (!personId) return 'var(--today-blue)'
  return people.find(p => p.id === personId)?.color || 'var(--text-muted)'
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
    recipes, mealPlan, addRecipe, deleteRecipe, addMealPlanEntry, deleteMealPlanEntry, addGroceryItems,
    houseProjects, addHouseProject, updateHouseProject, deleteHouseProject,
    stores, addStore, updateStore, deleteStore,
    trips, addTrip, updateTrip, deleteTrip, addTripActivity, updateTripActivity, deleteTripActivity,
  } = useCalendarData()
  const { settings, save: saveSettings } = useSettings()
  const asleep = useSleepMode(settings.sleep_start, settings.sleep_end)
  const { theme, toggle: toggleTheme } = useTheme(settings.weather_lat, settings.weather_lon)
  useKeyboardAvoidance()

  const [view, setView] = useState('month')
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())
  // Shared between Day and Week views -- switching between them keeps you
  // looking at the same date instead of resetting.
  const [dateAnchor, setDateAnchor] = useState(today)
  const [selectedDay, setSelectedDay] = useState(null)
  const [editingEvent, setEditingEvent] = useState(null)
  const [activePanel, setActivePanel] = useState(null) // 'settings' | 'share'
  const [locked, setLocked] = useState(false)
  const [filterPerson, setFilterPerson] = useState(null)
  const [now, setNow] = useState(new Date())
  const [mealSlot, setMealSlot] = useState(null) // { day, mealType } -- AssignMealModal target
  const [importingRecipe, setImportingRecipe] = useState(false)
  const [viewingMeal, setViewingMeal] = useState(null) // { entry, recipe }

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(t)
  }, [])

  // Flipping the Chores feature flag off while someone's sitting on that
  // tab would otherwise leave them staring at a view with no way back to
  // it in the switcher.
  useEffect(() => {
    if (view === 'chores' && settings.chores_enabled === false) setView('month')
  }, [view, settings.chores_enabled])

  const cells = useMemo(() => buildMonthMatrix(viewYear, viewMonth), [viewYear, viewMonth])

  const weekDays = useMemo(() => {
    const startOffset = dateAnchor.getDay()
    const start = new Date(dateAnchor)
    start.setDate(start.getDate() - startOffset)
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    })
  }, [dateAnchor])

  // Family/shared events (person_id null) always stay visible; a person
  // filter only narrows down everyone *else's* events.
  const filteredEvents = useMemo(() => {
    if (!filterPerson) return events
    return events.filter(e => !e.person_id || e.person_id === filterPerson)
  }, [events, filterPerson])

  // Per-cell rendering plan for the month grid: which event occupies which
  // lane on this day (so a multi-day event's chips line up into one bar
  // across the cells it spans), and how many more didn't fit. Computed one
  // week-row (7 cells) at a time since lanes are only shared within a row.
  const monthLayout = useMemo(() => {
    const perCell = []
    for (let w = 0; w < cells.length / 7; w++) {
      const weekDaysChunk = cells.slice(w * 7, w * 7 + 7)
      const weekEvents = filteredEvents.filter(ev => weekDaysChunk.some(d => eventOverlapsDay(ev, d)))
      const placed = assignWeekLanes(weekDaysChunk, weekEvents)
      // Only reserve as many chip-height rows as this particular week
      // actually uses (capped at MAX_MONTH_LANES) -- a light week with just
      // one event, or none at all, shouldn't pay for two full rows of
      // invisible placeholder chips every cell will never fill.
      const laneCount = Math.min(MAX_MONTH_LANES, placed.reduce((max, p) => Math.max(max, p.lane + 1), 0))
      for (let i = 0; i < 7; i++) {
        const segments = placed
          .filter(p => p.lane < MAX_MONTH_LANES && p.startIdx <= i && p.endIdx >= i)
          .map(p => ({ ev: p.ev, lane: p.lane, isStart: p.startIdx === i, isEnd: p.endIdx === i }))
        const overflow = placed.filter(p => p.lane >= MAX_MONTH_LANES && p.startIdx <= i && p.endIdx >= i).length
        perCell.push({ segments, overflow, laneCount })
      }
    }
    return perCell
  }, [cells, filteredEvents])

  function goToMonth(delta) {
    let m = viewMonth + delta, y = viewYear
    if (m < 0) { m = 11; y -= 1 }
    if (m > 11) { m = 0; y += 1 }
    setViewMonth(m); setViewYear(y)
  }

  function goToday() {
    setViewMonth(today.getMonth()); setViewYear(today.getFullYear())
  }

  function goToDay(delta) {
    setDateAnchor(d => {
      const next = new Date(d)
      next.setDate(next.getDate() + delta)
      return next
    })
  }

  function goToWeek(delta) {
    setDateAnchor(d => {
      const next = new Date(d)
      next.setDate(next.getDate() + delta * 7)
      return next
    })
  }

  function goToTodayDate() {
    setDateAnchor(today)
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

  async function handleSave(payload, scope = 'all') {
    if (payload.id) {
      await updateEvent(payload, scope)
    } else {
      await addEvent(payload)
    }
    closeEditor()
  }

  async function handleDelete(event, scope = 'all') {
    await deleteEvent(event, scope)
    closeEditor()
  }

  const todoLists = lists.filter(l => l.kind === 'todo')
  const groceryLists = lists.filter(l => l.kind === 'grocery')

  function openMealSlot(day, mealType) {
    if (locked) return
    setMealSlot({ day, mealType })
  }

  async function assignMeal(payload) {
    if (!mealSlot) return
    await addMealPlanEntry({ for_date: dateKey(mealSlot.day), meal_type: mealSlot.mealType, ...payload })
    setMealSlot(null)
  }

  // Reached either from a meal slot ("+ Import a new recipe") or standalone
  // from the Meals tab header -- only the former also assigns the result.
  async function saveImportedRecipe(recipeInput) {
    const recipe = await addRecipe(recipeInput)
    setImportingRecipe(false)
    if (mealSlot) {
      await addMealPlanEntry({ for_date: dateKey(mealSlot.day), meal_type: mealSlot.mealType, recipe_id: recipe.id })
      setMealSlot(null)
    }
  }

  async function removeMealEntry() {
    if (!viewingMeal) return
    await deleteMealPlanEntry(viewingMeal.entry.id)
    setViewingMeal(null)
  }

  async function removeRecipeEntirely() {
    if (!viewingMeal?.recipe) return
    await deleteRecipe(viewingMeal.recipe.id)
    setViewingMeal(null)
  }

  async function addIngredientsToGrocery(ingredientTexts) {
    const listId = groceryLists[0]?.id
    if (!listId) return
    await addGroceryItems(listId, ingredientTexts)
    setViewingMeal(null)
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
        <div className="header-clock">
          <div className="header-time">
            {now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })}
          </div>
          <div className="header-date">
            {now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
          </div>
          {demoMode && <span className="demo-badge">Demo data — connect Supabase</span>}
        </div>

        <WeatherPill lat={settings.weather_lat} lon={settings.weather_lon} />

        <div className="header-right">
          <PersonFilter people={people} filterPerson={filterPerson} onSelect={setFilterPerson} />
          <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" fill="var(--today-blue)" /></svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="5" fill="var(--today-blue)" /><g stroke="var(--today-blue)" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="1" x2="12" y2="4" /><line x1="12" y1="20" x2="12" y2="23" /><line x1="1" y1="12" x2="4" y2="12" /><line x1="20" y1="12" x2="23" y2="12" /><line x1="4.2" y1="4.2" x2="6.3" y2="6.3" /><line x1="17.7" y1="17.7" x2="19.8" y2="19.8" /><line x1="4.2" y1="19.8" x2="6.3" y2="17.7" /><line x1="17.7" y1="6.3" x2="19.8" y2="4.2" /></g></svg>
            )}
          </button>
          <button className="icon-btn" onClick={() => setActivePanel('share')} aria-label="Share access">⇪</button>
          <button className="icon-btn" onClick={() => setActivePanel('settings')} aria-label="Settings">⚙</button>
          <button className="add-btn" onClick={() => openAdd(now)} aria-label="Add event">+</button>
        </div>
      </div>

      <ViewSwitcher view={view} onChange={setView} choresEnabled={settings.chores_enabled !== false} />

      <div className="view-content">
        {view === 'month' && (
          <div className="date-view">
            <div className="date-view-header">
              <div className="date-view-label">{MONTH_NAMES[viewMonth]} {viewYear}</div>
              <div className="header-nav">
                <button className="nav-btn" onClick={() => goToMonth(-1)} aria-label="Previous month">‹</button>
                <button className="today-btn" onClick={goToday}>Today</button>
                <button className="nav-btn" onClick={() => goToMonth(1)} aria-label="Next month">›</button>
              </div>
            </div>
            <div className="weekday-row">
              {WEEKDAYS.map(w => <div key={w} className="weekday">{w}</div>)}
            </div>
            <div className="grid">
              {cells.map((d, i) => {
                const otherMonth = d.getMonth() !== viewMonth
                const isToday = isSameDay(d, today)
                const { segments, overflow, laneCount } = monthLayout[i]
                const lanes = Array.from({ length: laneCount }, (_, lane) => segments.find(s => s.lane === lane) || null)

                return (
                  <div
                    key={i}
                    className={`day-cell${otherMonth ? ' other-month' : ''}${isToday ? ' today' : ''}`}
                    onClick={() => openAdd(d)}
                  >
                    <div className="day-number">{d.getDate()}</div>
                    {lanes.map((seg, lane) => {
                      if (!seg) {
                        return <div key={`empty-${lane}`} className="event-chip" style={{ visibility: 'hidden' }} aria-hidden="true">&nbsp;</div>
                      }
                      const color = personColor(people, seg.ev.person_id)
                      const style = {
                        background: `color-mix(in srgb, ${color} 18%, var(--panel))`,
                        borderLeftColor: seg.isStart ? color : 'transparent',
                      }
                      // A multi-day event's chip is rendered once per day cell it
                      // touches -- bleeding the background into the cell's own
                      // padding (and squaring off the connecting corners) on
                      // every side that isn't the event's actual start/end is
                      // what makes those separate chips read as one continuous
                      // bar instead of individual per-day pills.
                      if (!seg.isStart) { style.marginLeft = -8; style.borderTopLeftRadius = 0; style.borderBottomLeftRadius = 0 }
                      if (!seg.isEnd) { style.marginRight = -8; style.borderTopRightRadius = 0; style.borderBottomRightRadius = 0 }
                      return (
                        <div
                          key={seg.ev.id}
                          className="event-chip"
                          style={style}
                          onClick={(e) => openEvent(seg.ev, e)}
                        >
                          {seg.isStart ? seg.ev.title : ' '}
                        </div>
                      )
                    })}
                    {overflow > 0 && <div className="event-more">+{overflow} more</div>}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {view === 'week' && (
          <div className="date-view">
            <div className="date-view-header">
              <div className="date-view-label">{weekRangeLabel(weekDays)}</div>
              <div className="header-nav">
                <button className="nav-btn" onClick={() => goToWeek(-1)} aria-label="Previous week">‹</button>
                <button className="today-btn" onClick={goToTodayDate}>Today</button>
                <button className="nav-btn" onClick={() => goToWeek(1)} aria-label="Next week">›</button>
              </div>
            </div>
            <WeekView days={weekDays} events={filteredEvents} people={people} onDayTap={openAdd} onEventTap={openEvent} />
          </div>
        )}

        {view === 'day' && (
          <div className="date-view">
            <div className="date-view-header">
              <div className="date-view-label">{dateAnchor.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</div>
              <div className="header-nav">
                <button className="nav-btn" onClick={() => goToDay(-1)} aria-label="Previous day">‹</button>
                <button className="today-btn" onClick={goToTodayDate}>Today</button>
                <button className="nav-btn" onClick={() => goToDay(1)} aria-label="Next day">›</button>
              </div>
            </div>
            <WeekView days={[dateAnchor]} events={filteredEvents} people={people} onDayTap={openAdd} onEventTap={openEvent} />
          </div>
        )}

        {view === 'schedule' && (
          <ScheduleView events={filteredEvents} people={people} onEventTap={openEvent} />
        )}

        {view === 'chores' && (
          <ChoresView
            tasks={tasks} people={people} taskCompletions={taskCompletions}
            onToggle={toggleTaskCompletion}
            onAdd={addTask}
            onRename={(id, title) => updateTask(id, { title })}
            onDelete={deleteTask}
            locked={locked}
          />
        )}

        {view === 'todo' && (
          <TodoView
            lists={todoLists} onToggleItem={toggleListItem} onAddItem={addListItem}
            onRenameItem={(id, text) => updateListItem(id, { text })}
            onDeleteItem={deleteListItem}
            locked={locked}
          />
        )}

        {view === 'grocery' && (
          <GroceryView
            lists={groceryLists} onToggleItem={toggleListItem} onAddItem={addListItem}
            onRenameItem={(id, text) => updateListItem(id, { text })}
            onSetCategory={(id, category) => updateListItem(id, { category })}
            onSetStore={(id, storeId) => updateListItem(id, { store_id: storeId })}
            onDeleteItem={deleteListItem}
            stores={stores} onAddStore={addStore}
            locked={locked}
          />
        )}

        {view === 'meals' && (
          <div className="date-view">
            <div className="date-view-header">
              <div className="date-view-label">{weekRangeLabel(weekDays)}</div>
              <div className="header-nav">
                <button className="nav-btn" onClick={() => goToWeek(-1)} aria-label="Previous week">‹</button>
                <button className="today-btn" onClick={goToTodayDate}>Today</button>
                <button className="nav-btn" onClick={() => goToWeek(1)} aria-label="Next week">›</button>
              </div>
            </div>
            <MealPlanView
              days={weekDays} mealPlan={mealPlan} recipes={recipes}
              onSlotTap={openMealSlot}
              onEntryTap={(entry, recipe) => setViewingMeal({ entry, recipe })}
              locked={locked}
            />
          </div>
        )}

        {view === 'projects' && (
          <ProjectsView
            projects={houseProjects}
            onAdd={addHouseProject}
            onUpdate={updateHouseProject}
            onDelete={deleteHouseProject}
            locked={locked}
          />
        )}

        {view === 'trips' && (
          <TripsView
            trips={trips}
            onAdd={addTrip}
            onUpdate={updateTrip}
            onDelete={deleteTrip}
            onAddActivity={addTripActivity}
            onUpdateActivity={updateTripActivity}
            onDeleteActivity={deleteTripActivity}
            locked={locked}
          />
        )}

        {view === 'weather' && (
          <WeatherView lat={settings.weather_lat} lon={settings.weather_lon} />
        )}
      </div>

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
          stores={stores}
          onAddStore={addStore}
          onUpdateStore={updateStore}
          onDeleteStore={deleteStore}
        />
      )}
      {activePanel === 'share' && (
        <SharePanel onClose={() => setActivePanel(null)} />
      )}

      {mealSlot && (
        <AssignMealModal
          day={mealSlot.day}
          mealType={mealSlot.mealType}
          recipes={recipes}
          onClose={() => setMealSlot(null)}
          onAssign={assignMeal}
          onImport={() => setImportingRecipe(true)}
        />
      )}

      {importingRecipe && (
        <RecipeImportModal
          onClose={() => setImportingRecipe(false)}
          onSave={saveImportedRecipe}
        />
      )}

      {viewingMeal && (
        <RecipeDetailModal
          recipe={viewingMeal.recipe}
          mealTitle={viewingMeal.entry.title}
          locked={locked}
          onClose={() => setViewingMeal(null)}
          onAddToGrocery={addIngredientsToGrocery}
          onRemoveFromDay={removeMealEntry}
          onDeleteRecipe={removeRecipeEntirely}
        />
      )}

      {asleep && <SleepOverlay />}
    </div>
  )
}
