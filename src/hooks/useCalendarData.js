import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase, HOUSEHOLD_ID, SUPABASE_CONFIGURED } from '../lib/supabaseClient'
import { guessGroceryCategory } from '../lib/groceryCategories'
import {
  expandRecurringEvents, formatRecurrenceRule, parseRecurrenceRule,
  isFirstOccurrence, truncateRuleBefore, remainderRule,
} from '../lib/recurrence'

function eventFieldsFromInput(input) {
  return {
    title: input.title,
    location: input.location ?? null,
    start_time: input.start_time,
    end_time: input.end_time,
    all_day: input.all_day,
    person_id: input.person_id,
  }
}

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function demoData() {
  const today = new Date()
  const people = [
    { id: 'p1', name: 'Mason', color: '#1a73e8' },
    { id: 'p2', name: 'Partner', color: '#33b679' },
    { id: 'p3', name: 'Kid', color: '#8e24aa' },
  ]
  const mk = (offset, title, hour, personId) => {
    const start = new Date(today)
    start.setDate(start.getDate() + offset)
    start.setHours(hour, 0, 0, 0)
    const end = new Date(start)
    end.setHours(hour + 1)
    return {
      id: `${offset}-${title}`,
      title,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      all_day: false,
      person_id: personId,
    }
  }
  const events = [
    mk(0, 'Soccer practice', 16, 'p3'),
    mk(0, 'Family dinner', 18, 'p1'),
    mk(2, 'Dentist - kid', 10, 'p3'),
    mk(5, 'Date night', 19, 'p2'),
    mk(-3, 'Trash pickup', 7, 'p1'),
    mk(9, "Game night", 20, 'p2'),
  ]
  const tasks = [
    { id: 't1', title: 'Make bed', person_id: 'p3', recurrence: 'daily' },
    { id: 't2', title: 'Feed the dog', person_id: 'p1', recurrence: 'daily' },
    { id: 't3', title: 'Take out recycling', person_id: 'p2', recurrence: 'weekly' },
  ]
  const stores = [
    { id: 'st1', name: 'Trader Joe\'s' },
    { id: 'st2', name: 'Costco' },
  ]
  const lists = [
    {
      id: 'l1', name: 'Grocery list', kind: 'grocery', items: [
        { id: 'i1', text: 'Milk', done: false, category: 'Dairy & Eggs', store_id: 'st1' },
        { id: 'i2', text: 'Eggs', done: false, category: 'Dairy & Eggs', store_id: 'st1' },
        { id: 'i3', text: 'Bread', done: true, category: 'Pantry', store_id: null },
        { id: 'i4', text: 'Bananas', done: false, category: 'Produce', store_id: 'st2' },
      ]
    },
    {
      id: 'l2', name: 'To-Do', kind: 'todo', items: [
        { id: 'i5', text: 'Renew car registration', done: false },
        { id: 'i6', text: 'Return library books', done: false },
      ]
    },
  ]
  const sources = [
    { id: 's1', label: 'Family (iCloud)', kind: 'icloud', writable: true },
  ]
  const recipes = [
    {
      id: 'r1', title: 'Sheet-pan fajitas', source_url: null, image_url: null,
      servings: '4', instructions: 'Toss everything with oil and spices.\nRoast at 425°F for 20 minutes.',
      ingredients: ['2 chicken breasts, sliced', '1 red bell pepper, sliced', '1 onion, sliced', '1 tbsp taco seasoning', 'Tortillas'],
    },
  ]
  const mealPlan = [
    { id: 'm1', for_date: dateKey(today), meal_type: 'dinner', recipe_id: 'r1', title: null },
  ]
  const houseProjects = [
    { id: 'hp1', title: 'Repaint the deck', size: 'large', priority: 'medium', done: false },
    { id: 'hp2', title: 'Fix squeaky door hinge', size: 'small', priority: 'low', done: false },
    { id: 'hp3', title: 'Replace water heater', size: 'large', priority: 'high', done: false },
  ]
  const trips = [
    {
      id: 't1', title: 'Hawaii', destination: 'Oahu, HI', start_date: null, end_date: null,
      status: 'idea', notes: '', activities: [
        { id: 'ta1', title: 'Snorkeling at Hanauma Bay', url: null, notes: null, done: false },
        { id: 'ta2', title: 'Hike Diamond Head', url: null, notes: null, done: true },
      ],
    },
    {
      id: 't2', title: 'Colorado ski trip', destination: 'Breckenridge, CO',
      start_date: dateKey(new Date(today.getFullYear(), today.getMonth() + 2, 10)),
      end_date: dateKey(new Date(today.getFullYear(), today.getMonth() + 2, 15)),
      status: 'booked', notes: 'Cabin booked through Airbnb', activities: [],
    },
  ]
  return { people, events, tasks, taskCompletions: [], lists, sources, recipes, mealPlan, houseProjects, stores, trips }
}

export function useCalendarData() {
  const [people, setPeople] = useState([])
  const [rawEvents, setRawEvents] = useState([])
  const [tasks, setTasks] = useState([])
  const [taskCompletions, setTaskCompletions] = useState([])
  const [lists, setLists] = useState([])
  const [sources, setSources] = useState([])
  const [recipes, setRecipes] = useState([])
  const [mealPlan, setMealPlan] = useState([])
  const [houseProjects, setHouseProjects] = useState([])
  const [stores, setStores] = useState([])
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const demoMode = !SUPABASE_CONFIGURED

  // Recurring events are expanded here, once, into the flat shape every
  // view already renders -- Month/Week/Day/Schedule need no changes, they
  // just see more items in the array (see src/lib/recurrence.js).
  const events = useMemo(() => {
    const windowStart = new Date()
    windowStart.setDate(windowStart.getDate() - 30)
    const windowEnd = new Date()
    windowEnd.setDate(windowEnd.getDate() + 120)
    return expandRecurringEvents(rawEvents, windowStart, windowEnd)
  }, [rawEvents])

  const loadAll = useCallback(async (attempt = 1) => {
    if (demoMode) {
      const d = demoData()
      setPeople(d.people)
      setRawEvents(d.events)
      setTasks(d.tasks)
      setTaskCompletions(d.taskCompletions)
      setLists(d.lists)
      setSources(d.sources)
      setRecipes(d.recipes)
      setMealPlan(d.mealPlan)
      setHouseProjects(d.houseProjects)
      setStores(d.stores)
      setTrips(d.trips)
      setLoading(false)
      return
    }

    const windowStart = new Date()
    windowStart.setDate(windowStart.getDate() - 30)
    const windowEnd = new Date()
    windowEnd.setDate(windowEnd.getDate() + 120)

    const [peopleRes, eventsRes, tasksRes, completionsRes, listsRes, itemsRes, sourcesRes, recipesRes, ingredientsRes, mealPlanRes, projectsRes, storesRes, tripsRes, tripActivitiesRes] = await Promise.all([
      supabase.from('people').select('*').eq('household_id', HOUSEHOLD_ID),
      // A recurring master's own start_time is its first occurrence, which
      // can be arbitrarily far in the past for a long-running series -- so
      // besides the normal date window, also pull in every master and
      // exception row regardless of its own start_time (expandRecurringEvents
      // needs the whole master to generate occurrences into the window).
      supabase.from('events').select('*')
        .eq('household_id', HOUSEHOLD_ID)
        .neq('sync_state', 'pending_delete')
        .or(`and(start_time.gte.${windowStart.toISOString()},start_time.lte.${windowEnd.toISOString()}),recurrence_rule.not.is.null,recurrence_id.not.is.null`),
      supabase.from('tasks').select('*').eq('household_id', HOUSEHOLD_ID).eq('active', true),
      supabase.from('task_completions').select('*').gte('for_date', dateKey(windowStart)),
      supabase.from('lists').select('*').eq('household_id', HOUSEHOLD_ID),
      supabase.from('list_items').select('*'),
      supabase.from('calendar_sources').select('*').eq('household_id', HOUSEHOLD_ID),
      supabase.from('recipes').select('*').eq('household_id', HOUSEHOLD_ID),
      supabase.from('recipe_ingredients').select('*').order('position'),
      supabase.from('meal_plan').select('*')
        .eq('household_id', HOUSEHOLD_ID)
        .gte('for_date', dateKey(windowStart))
        .lte('for_date', dateKey(windowEnd)),
      supabase.from('house_projects').select('*').eq('household_id', HOUSEHOLD_ID),
      supabase.from('stores').select('*').eq('household_id', HOUSEHOLD_ID),
      supabase.from('trips').select('*').eq('household_id', HOUSEHOLD_ID),
      supabase.from('trip_activities').select('*'),
    ])

    // supabase-js resolves { data: null, error } on a failed query instead
    // of throwing, so Promise.all above still "succeeds" even when one
    // request in the batch hit a transient blip (flaky cellular at cold
    // start, a momentary auth-token refresh race, ...) while its siblings
    // didn't. Left unhandled, that reads as "this list/setting is just
    // empty" -- indistinguishable from genuinely having no data -- until
    // something else (a manual relaunch) triggers a fresh, successful
    // load. Retry the whole batch a couple of times first instead.
    const allResults = [
      peopleRes, eventsRes, tasksRes, completionsRes, listsRes, itemsRes,
      sourcesRes, recipesRes, ingredientsRes, mealPlanRes, projectsRes, storesRes,
      tripsRes, tripActivitiesRes,
    ]
    if (allResults.some(r => r.error) && attempt < 5) {
      setTimeout(() => loadAll(attempt + 1), Math.min(2000 * attempt, 10000))
      return
    }

    setPeople(peopleRes.data || [])
    setRawEvents(eventsRes.data || [])
    setTasks(tasksRes.data || [])
    setTaskCompletions(completionsRes.data || [])
    setLists((listsRes.data || []).map(l => ({
      ...l,
      items: (itemsRes.data || []).filter(i => i.list_id === l.id),
    })))
    setSources(sourcesRes.data || [])
    setRecipes((recipesRes.data || []).map(r => ({
      ...r,
      ingredients: (ingredientsRes.data || []).filter(i => i.recipe_id === r.id).map(i => i.text),
    })))
    setMealPlan(mealPlanRes.data || [])
    setHouseProjects(projectsRes.data || [])
    setStores(storesRes.data || [])
    setTrips((tripsRes.data || []).map(t => ({
      ...t,
      activities: (tripActivitiesRes.data || []).filter(a => a.trip_id === t.id),
    })))
    setLoading(false)
  }, [demoMode])

  useEffect(() => {
    loadAll()
    if (demoMode) return

    // Every Realtime change triggers a full reload of the household, and
    // changes arrive in bursts (a sync run touching several events, a
    // recipe insert plus its ingredients) -- collapse each burst into one
    // reload instead of one per row.
    let reloadTimer = null
    const scheduleReload = () => {
      clearTimeout(reloadTimer)
      reloadTimer = setTimeout(() => loadAll(), 1500)
    }

    const channel = supabase
      .channel('household-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `household_id=eq.${HOUSEHOLD_ID}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `household_id=eq.${HOUSEHOLD_ID}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_completions' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'list_items' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recipes', filter: `household_id=eq.${HOUSEHOLD_ID}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recipe_ingredients' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_plan', filter: `household_id=eq.${HOUSEHOLD_ID}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'house_projects', filter: `household_id=eq.${HOUSEHOLD_ID}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stores', filter: `household_id=eq.${HOUSEHOLD_ID}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `household_id=eq.${HOUSEHOLD_ID}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_activities' }, scheduleReload)
      .subscribe()

    // Belt-and-suspenders on top of Realtime, for the case this kiosk cares
    // about most: a cold boot after a power outage, where the browser can
    // start loading before the network (or NTP, which HTTPS cert validation
    // depends on) is actually ready. The initial loadAll()'s own quick
    // retries can still lose that race, and there's no reload happening
    // afterwards to give it another shot -- so give it two more nets: fire
    // the moment the browser reports connectivity again, and otherwise just
    // re-poll periodically regardless of whether Realtime looks healthy.
    const onOnline = () => loadAll()
    window.addEventListener('online', onOnline)
    const poll = setInterval(loadAll, 5 * 60 * 1000)

    return () => {
      clearTimeout(reloadTimer)
      supabase.removeChannel(channel)
      window.removeEventListener('online', onOnline)
      clearInterval(poll)
    }
  }, [demoMode, loadAll])

  // The one source we're allowed to write into. Events created here get
  // queued as pending_create; the Pi's sync job pushes them to iCloud on its
  // next run, which is what makes this app the single place you type things.
  const writableSource = sources.find(s => s.writable) || null

  const addEvent = useCallback(async (input) => {
    // A recurring master syncs like any other event: icloud_sync.py pushes
    // it as one series (RRULE), folding its exception rows in as EXDATEs /
    // overrides. Exception rows themselves never get a source_id -- they
    // only ever travel as part of their master (see markSeriesDirty).
    const recurrenceRule = input.recurrence ? formatRecurrenceRule(input.recurrence) : null
    if (demoMode) {
      setRawEvents(prev => [...prev, {
        id: `local-${Date.now()}`, ...eventFieldsFromInput(input), recurrence_rule: recurrenceRule,
      }])
      return
    }
    await supabase.from('events').insert({
      household_id: HOUSEHOLD_ID,
      ...eventFieldsFromInput(input),
      recurrence_rule: recurrenceRule,
      source_id: writableSource?.id ?? null,
      sync_state: writableSource ? 'pending_create' : 'local',
    })
    await loadAll()
  }, [demoMode, writableSource, loadAll])

  // The sync_state an edit to row `id` should leave it in: one still waiting
  // on its first push stays pending_create (otherwise we'd try to update
  // something the calendar has never heard of), a local-only one stays
  // local, anything else needs pushing again.
  async function editedSyncState(id) {
    const { data } = await supabase.from('events').select('sync_state').eq('id', id).maybeSingle()
    const state = data?.sync_state
    if (state === 'pending_create' || state === 'pending_delete') return state
    if (!state || state === 'local') return 'local'
    return 'pending_update'
  }

  // An exception row changing means its master's series has to be pushed
  // again as a whole. Called *before* touching the exception, so the sync
  // job's pull (which reconciles a synced master's exceptions against
  // Apple's copy) can never see the new exception while the master still
  // reads as synced, and delete it as stale.
  async function markSeriesDirty(masterId) {
    if (await editedSyncState(masterId) === 'pending_update') {
      await supabase.from('events').update({ sync_state: 'pending_update' }).eq('id', masterId)
    }
  }

  // Delete a plain event or a whole series: rows the calendar has never
  // seen go immediately (cascade takes a master's exceptions); anything
  // synced becomes a pending_delete tombstone for the sync job to push.
  async function removeEventRow(id) {
    const { data } = await supabase.from('events').select('sync_state').eq('id', id).maybeSingle()
    if (!data) return
    if (data.sync_state === 'local' || data.sync_state === 'pending_create') {
      await supabase.from('events').delete().eq('id', id)
    } else {
      await supabase.from('events').update({ sync_state: 'pending_delete' }).eq('id', id)
    }
  }

  // recurrence_rule only changes when the caller explicitly touched the
  // Repeat picker -- `input.recurrence` is `undefined` when the editor hid
  // that section entirely (a synced event), meaning "leave it alone."
  function recurrenceRulePatch(input) {
    if (input.recurrence === undefined) return {}
    return { recurrence_rule: input.recurrence ? formatRecurrenceRule(input.recurrence) : null }
  }

  // scope: 'all' (default) edits the whole series (or a plain event);
  // 'this' edits only the tapped occurrence via an exception row; 'future'
  // splits the series at that occurrence. See supabase/migrations/012_recurring_events.sql
  // and src/lib/recurrence.js for the exceptions/split model.
  const updateEvent = useCallback(async (input, scope = 'all') => {
    const masterId = input.recurrence_master_id || null
    const fields = eventFieldsFromInput(input)

    if (demoMode) {
      if (!masterId || scope === 'all') {
        const targetId = masterId || input.id
        setRawEvents(prev => prev.map(e => e.id === targetId ? { ...e, ...fields, ...recurrenceRulePatch(input) } : e))
        return
      }
      const master = rawEvents.find(e => e.id === masterId)
      const masterRule = master ? parseRecurrenceRule(master.recurrence_rule) : null
      const seriesStart = master ? new Date(master.start_time) : null
      const originalStart = new Date(input.recurrence_original_start)

      if (scope === 'this') {
        if (input.is_virtual) {
          setRawEvents(prev => [...prev, {
            id: `local-${Date.now()}`, recurrence_id: masterId,
            recurrence_original_start: originalStart.toISOString(), ...fields,
          }])
        } else {
          setRawEvents(prev => prev.map(e => e.id === input.id ? { ...e, ...fields } : e))
        }
        return
      }

      // scope === 'future'
      if (!master || !masterRule || isFirstOccurrence(masterRule, seriesStart, originalStart)) {
        setRawEvents(prev => prev.map(e => e.id === masterId ? { ...e, ...fields, ...recurrenceRulePatch(input) } : e))
        return
      }
      const truncated = truncateRuleBefore(masterRule, seriesStart, originalStart)
      const remainder = input.recurrence ? formatRecurrenceRule(input.recurrence) : remainderRule(masterRule, seriesStart, originalStart)
      const newMasterId = `local-${Date.now()}`
      setRawEvents(prev => [
        ...prev.map(e => {
          if (e.id === masterId) return { ...e, recurrence_rule: truncated }
          if (e.recurrence_id === masterId && new Date(e.recurrence_original_start) >= originalStart) {
            return { ...e, recurrence_id: newMasterId }
          }
          return e
        }),
        { id: newMasterId, ...fields, recurrence_rule: remainder },
      ])
      return
    }

    if (!masterId || scope === 'all') {
      const targetId = masterId || input.id
      const rulePatch = recurrenceRulePatch(input)
      await supabase.from('events').update({
        ...fields,
        ...rulePatch,
        sync_state: await editedSyncState(targetId),
      }).eq('id', targetId)
      if (masterId && rulePatch.recurrence_rule === null) {
        // Repeat turned off: the per-occurrence exceptions no longer apply.
        await supabase.from('events').delete().eq('recurrence_id', targetId)
      }
      await loadAll()
      return
    }

    if (scope === 'this') {
      await markSeriesDirty(masterId)
      if (input.is_virtual) {
        await supabase.from('events').insert({
          household_id: HOUSEHOLD_ID,
          recurrence_id: masterId,
          recurrence_original_start: input.recurrence_original_start,
          ...fields,
          source_id: null,
          sync_state: 'local',
        })
      } else {
        await supabase.from('events').update(fields).eq('id', input.id)
      }
      await loadAll()
      return
    }

    // scope === 'future'
    const { data: master } = await supabase.from('events').select('*').eq('id', masterId).maybeSingle()
    const masterRule = master ? parseRecurrenceRule(master.recurrence_rule) : null
    const seriesStart = master ? new Date(master.start_time) : null
    const originalStart = new Date(input.recurrence_original_start)

    if (!master || !masterRule || isFirstOccurrence(masterRule, seriesStart, originalStart)) {
      if (master) {
        const rulePatch = recurrenceRulePatch(input)
        await supabase.from('events').update({
          ...fields, ...rulePatch, sync_state: await editedSyncState(masterId),
        }).eq('id', masterId)
        if (rulePatch.recurrence_rule === null) {
          await supabase.from('events').delete().eq('recurrence_id', masterId)
        }
      }
      await loadAll()
      return
    }

    const truncated = truncateRuleBefore(masterRule, seriesStart, originalStart)
    const remainder = input.recurrence ? formatRecurrenceRule(input.recurrence) : remainderRule(masterRule, seriesStart, originalStart)
    await supabase.from('events').update({
      recurrence_rule: truncated, sync_state: await editedSyncState(masterId),
    }).eq('id', masterId)
    // The split-off remainder is a brand-new series on the same calendar.
    const { data: newMaster } = await supabase.from('events').insert({
      household_id: HOUSEHOLD_ID, ...fields, recurrence_rule: remainder,
      source_id: master.source_id ?? null,
      sync_state: master.source_id ? 'pending_create' : 'local',
    }).select().single()
    if (newMaster) {
      await supabase.from('events').update({ recurrence_id: newMaster.id })
        .eq('recurrence_id', masterId)
        .gte('recurrence_original_start', originalStart.toISOString())
    }
    await loadAll()
  }, [demoMode, rawEvents, loadAll])

  const deleteEvent = useCallback(async (event, scope = 'all') => {
    const masterId = event.recurrence_master_id || null

    if (demoMode) {
      if (!masterId || scope === 'all') {
        setRawEvents(prev => prev.filter(e => e.id !== (masterId || event.id)))
        return
      }
      if (scope === 'this') {
        if (event.is_virtual) {
          setRawEvents(prev => [...prev, {
            id: `local-${Date.now()}`, recurrence_id: masterId,
            recurrence_original_start: event.recurrence_original_start, recurrence_cancelled: true,
            title: event.title, start_time: event.start_time, all_day: event.all_day,
          }])
        } else {
          setRawEvents(prev => prev.map(e => e.id === event.id ? { ...e, recurrence_cancelled: true } : e))
        }
        return
      }
      // scope === 'future'
      const master = rawEvents.find(e => e.id === masterId)
      const masterRule = master ? parseRecurrenceRule(master.recurrence_rule) : null
      const seriesStart = master ? new Date(master.start_time) : null
      const originalStart = new Date(event.recurrence_original_start)
      if (!master || !masterRule || isFirstOccurrence(masterRule, seriesStart, originalStart)) {
        setRawEvents(prev => prev.filter(e => e.id !== masterId))
        return
      }
      const truncated = truncateRuleBefore(masterRule, seriesStart, originalStart)
      setRawEvents(prev => prev
        .filter(e => !(e.recurrence_id === masterId && new Date(e.recurrence_original_start) >= originalStart))
        .map(e => e.id === masterId ? { ...e, recurrence_rule: truncated } : e))
      return
    }

    if (!masterId || scope === 'all') {
      // Looked up fresh rather than read off `event`: for a series, the
      // tapped occurrence may be an exception row whose own sync_state
      // says nothing about the master's.
      await removeEventRow(masterId || event.id)
      await loadAll()
      return
    }

    if (scope === 'this') {
      await markSeriesDirty(masterId)
      if (event.is_virtual) {
        await supabase.from('events').insert({
          household_id: HOUSEHOLD_ID,
          recurrence_id: masterId,
          recurrence_original_start: event.recurrence_original_start,
          recurrence_cancelled: true,
          title: event.title,
          start_time: event.start_time,
          all_day: event.all_day,
          source_id: null,
          sync_state: 'local',
        })
      } else {
        await supabase.from('events').update({ recurrence_cancelled: true }).eq('id', event.id)
      }
      await loadAll()
      return
    }

    // scope === 'future'
    const { data: master } = await supabase.from('events').select('*').eq('id', masterId).maybeSingle()
    const masterRule = master ? parseRecurrenceRule(master.recurrence_rule) : null
    const seriesStart = master ? new Date(master.start_time) : null
    const originalStart = new Date(event.recurrence_original_start)

    if (!master || !masterRule || isFirstOccurrence(masterRule, seriesStart, originalStart)) {
      if (master) await removeEventRow(masterId)
      await loadAll()
      return
    }

    const truncated = truncateRuleBefore(masterRule, seriesStart, originalStart)
    await supabase.from('events').update({
      recurrence_rule: truncated, sync_state: await editedSyncState(masterId),
    }).eq('id', masterId)
    await supabase.from('events').delete()
      .eq('recurrence_id', masterId)
      .gte('recurrence_original_start', originalStart.toISOString())
    await loadAll()
  }, [demoMode, rawEvents, loadAll])

  const toggleTaskCompletion = useCallback(async (taskId, forDate, personId) => {
    const existing = taskCompletions.find(c => c.task_id === taskId && c.for_date === forDate)
    if (demoMode) {
      setTaskCompletions(prev => existing
        ? prev.filter(c => c !== existing)
        : [...prev, { id: `local-${Date.now()}`, task_id: taskId, for_date: forDate, completed_by: personId }])
      return
    }
    if (existing) {
      await supabase.from('task_completions').delete().eq('id', existing.id)
    } else {
      await supabase.from('task_completions').insert({ task_id: taskId, for_date: forDate, completed_by: personId })
    }
    await loadAll()
  }, [demoMode, taskCompletions, loadAll])

  const toggleListItem = useCallback(async (item) => {
    if (demoMode) {
      setLists(prev => prev.map(l => ({
        ...l,
        items: l.items.map(i => i.id === item.id ? { ...i, done: !i.done } : i),
      })))
      return
    }
    await supabase.from('list_items').update({ done: !item.done }).eq('id', item.id)
    await loadAll()
  }, [demoMode, loadAll])

  const addListItem = useCallback(async (listId, text, category = null) => {
    if (demoMode) {
      setLists(prev => prev.map(l => l.id === listId
        ? { ...l, items: [...l.items, { id: `local-${Date.now()}`, text, done: false, category }] }
        : l))
      return
    }
    await supabase.from('list_items').insert({ list_id: listId, text, done: false, category })
    await loadAll()
  }, [demoMode, loadAll])

  const updateListItem = useCallback(async (itemId, patch) => {
    if (demoMode) {
      setLists(prev => prev.map(l => ({
        ...l,
        items: l.items.map(i => i.id === itemId ? { ...i, ...patch } : i),
      })))
      return
    }
    await supabase.from('list_items').update(patch).eq('id', itemId)
    await loadAll()
  }, [demoMode, loadAll])

  const deleteListItem = useCallback(async (itemId) => {
    if (demoMode) {
      setLists(prev => prev.map(l => ({ ...l, items: l.items.filter(i => i.id !== itemId) })))
      return
    }
    await supabase.from('list_items').delete().eq('id', itemId)
    await loadAll()
  }, [demoMode, loadAll])

  const addTask = useCallback(async ({ title, person_id, recurrence }) => {
    if (demoMode) {
      setTasks(prev => [...prev, { id: `local-${Date.now()}`, title, person_id, recurrence }])
      return
    }
    await supabase.from('tasks').insert({
      household_id: HOUSEHOLD_ID, title, person_id, recurrence, active: true,
    })
    await loadAll()
  }, [demoMode, loadAll])

  const updateTask = useCallback(async (taskId, patch) => {
    if (demoMode) {
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...patch } : t))
      return
    }
    await supabase.from('tasks').update(patch).eq('id', taskId)
    await loadAll()
  }, [demoMode, loadAll])

  const deleteTask = useCallback(async (taskId) => {
    if (demoMode) {
      setTasks(prev => prev.filter(t => t.id !== taskId))
      return
    }
    // Soft delete -- keeps historical completions intact rather than
    // cascading them away.
    await supabase.from('tasks').update({ active: false }).eq('id', taskId)
    await loadAll()
  }, [demoMode, loadAll])

  const addPerson = useCallback(async ({ name, color }) => {
    if (demoMode) {
      setPeople(prev => [...prev, { id: `local-${Date.now()}`, name, color }])
      return
    }
    await supabase.from('people').insert({ household_id: HOUSEHOLD_ID, name, color })
    await loadAll()
  }, [demoMode, loadAll])

  const updatePerson = useCallback(async (personId, patch) => {
    if (demoMode) {
      setPeople(prev => prev.map(p => p.id === personId ? { ...p, ...patch } : p))
      return
    }
    await supabase.from('people').update(patch).eq('id', personId)
    await loadAll()
  }, [demoMode, loadAll])

  const deletePerson = useCallback(async (personId) => {
    if (demoMode) {
      setPeople(prev => prev.filter(p => p.id !== personId))
      return
    }
    // Events/tasks referencing this person just lose the reference
    // (person_id -> set null via the FK) rather than being deleted too.
    await supabase.from('people').delete().eq('id', personId)
    await loadAll()
  }, [demoMode, loadAll])

  const addStore = useCallback(async (name) => {
    if (demoMode) {
      setStores(prev => [...prev, { id: `local-${Date.now()}`, name }])
      return
    }
    await supabase.from('stores').insert({ household_id: HOUSEHOLD_ID, name })
    await loadAll()
  }, [demoMode, loadAll])

  const updateStore = useCallback(async (storeId, patch) => {
    if (demoMode) {
      setStores(prev => prev.map(s => s.id === storeId ? { ...s, ...patch } : s))
      return
    }
    await supabase.from('stores').update(patch).eq('id', storeId)
    await loadAll()
  }, [demoMode, loadAll])

  const deleteStore = useCallback(async (storeId) => {
    if (demoMode) {
      setStores(prev => prev.filter(s => s.id !== storeId))
      return
    }
    // Grocery items referencing this store just lose the reference
    // (store_id -> set null via the FK) rather than being deleted too.
    await supabase.from('stores').delete().eq('id', storeId)
    await loadAll()
  }, [demoMode, loadAll])

  const addRecipe = useCallback(async ({ title, source_url = null, image_url = null, servings = null, instructions = null, ingredients = [] }) => {
    if (demoMode) {
      const id = `local-${Date.now()}`
      setRecipes(prev => [...prev, { id, title, source_url, image_url, servings, instructions, ingredients }])
      return { id, title, source_url, image_url, servings, instructions, ingredients }
    }
    const { data: recipe, error } = await supabase.from('recipes').insert({
      household_id: HOUSEHOLD_ID, title, source_url, image_url, servings, instructions,
    }).select().single()
    if (error || !recipe) throw error || new Error('Recipe insert failed')

    const rows = ingredients.filter(Boolean).map((text, i) => ({ recipe_id: recipe.id, position: i, text }))
    if (rows.length > 0) {
      await supabase.from('recipe_ingredients').insert(rows)
    }
    await loadAll()
    return recipe
  }, [demoMode, loadAll])

  const deleteRecipe = useCallback(async (recipeId) => {
    if (demoMode) {
      setRecipes(prev => prev.filter(r => r.id !== recipeId))
      setMealPlan(prev => prev.filter(m => m.recipe_id !== recipeId))
      return
    }
    // meal_plan.recipe_id cascades on delete, recipe_ingredients too.
    await supabase.from('recipes').delete().eq('id', recipeId)
    await loadAll()
  }, [demoMode, loadAll])

  const addMealPlanEntry = useCallback(async ({ for_date, meal_type, recipe_id = null, title = null }) => {
    if (demoMode) {
      setMealPlan(prev => [...prev, { id: `local-${Date.now()}`, for_date, meal_type, recipe_id, title }])
      return
    }
    await supabase.from('meal_plan').insert({
      household_id: HOUSEHOLD_ID, for_date, meal_type, recipe_id, title,
    })
    await loadAll()
  }, [demoMode, loadAll])

  const deleteMealPlanEntry = useCallback(async (entryId) => {
    if (demoMode) {
      setMealPlan(prev => prev.filter(m => m.id !== entryId))
      return
    }
    await supabase.from('meal_plan').delete().eq('id', entryId)
    await loadAll()
  }, [demoMode, loadAll])

  // Bulk insert so importing a whole recipe's worth of ingredients is one
  // round trip instead of one addListItem (and one loadAll) per line.
  const addGroceryItems = useCallback(async (listId, texts) => {
    const clean = texts.map(t => t.trim()).filter(Boolean)
    if (clean.length === 0) return
    if (demoMode) {
      setLists(prev => prev.map(l => l.id === listId
        ? { ...l, items: [...l.items, ...clean.map((text, i) => ({ id: `local-${Date.now()}-${i}`, text, done: false, category: guessGroceryCategory(text) }))] }
        : l))
      return
    }
    await supabase.from('list_items').insert(clean.map(text => ({ list_id: listId, text, done: false, category: guessGroceryCategory(text) })))
    await loadAll()
  }, [demoMode, loadAll])

  const addHouseProject = useCallback(async ({ title, size = 'medium', priority = 'medium' }) => {
    if (demoMode) {
      setHouseProjects(prev => [...prev, { id: `local-${Date.now()}`, title, size, priority, done: false }])
      return
    }
    await supabase.from('house_projects').insert({
      household_id: HOUSEHOLD_ID, title, size, priority, done: false,
    })
    await loadAll()
  }, [demoMode, loadAll])

  const updateHouseProject = useCallback(async (id, patch) => {
    if (demoMode) {
      setHouseProjects(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p))
      return
    }
    await supabase.from('house_projects').update(patch).eq('id', id)
    await loadAll()
  }, [demoMode, loadAll])

  const deleteHouseProject = useCallback(async (id) => {
    if (demoMode) {
      setHouseProjects(prev => prev.filter(p => p.id !== id))
      return
    }
    await supabase.from('house_projects').delete().eq('id', id)
    await loadAll()
  }, [demoMode, loadAll])

  const addTrip = useCallback(async ({ title, destination = null, start_date = null, end_date = null }) => {
    if (demoMode) {
      setTrips(prev => [...prev, {
        id: `local-${Date.now()}`, title, destination, start_date, end_date,
        status: 'idea', notes: '', activities: [],
      }])
      return
    }
    await supabase.from('trips').insert({
      household_id: HOUSEHOLD_ID, title, destination, start_date, end_date, status: 'idea',
    })
    await loadAll()
  }, [demoMode, loadAll])

  const updateTrip = useCallback(async (tripId, patch) => {
    if (demoMode) {
      setTrips(prev => prev.map(t => t.id === tripId ? { ...t, ...patch } : t))
      return
    }
    await supabase.from('trips').update(patch).eq('id', tripId)
    await loadAll()
  }, [demoMode, loadAll])

  const deleteTrip = useCallback(async (tripId) => {
    if (demoMode) {
      setTrips(prev => prev.filter(t => t.id !== tripId))
      return
    }
    // trip_activities cascades on delete.
    await supabase.from('trips').delete().eq('id', tripId)
    await loadAll()
  }, [demoMode, loadAll])

  const addTripActivity = useCallback(async (tripId, { title, url = null, notes = null }) => {
    if (demoMode) {
      setTrips(prev => prev.map(t => t.id === tripId
        ? { ...t, activities: [...t.activities, { id: `local-${Date.now()}`, title, url, notes, done: false }] }
        : t))
      return
    }
    await supabase.from('trip_activities').insert({ trip_id: tripId, title, url, notes, done: false })
    await loadAll()
  }, [demoMode, loadAll])

  const updateTripActivity = useCallback(async (activityId, patch) => {
    if (demoMode) {
      setTrips(prev => prev.map(t => ({
        ...t,
        activities: t.activities.map(a => a.id === activityId ? { ...a, ...patch } : a),
      })))
      return
    }
    await supabase.from('trip_activities').update(patch).eq('id', activityId)
    await loadAll()
  }, [demoMode, loadAll])

  const deleteTripActivity = useCallback(async (activityId) => {
    if (demoMode) {
      setTrips(prev => prev.map(t => ({ ...t, activities: t.activities.filter(a => a.id !== activityId) })))
      return
    }
    await supabase.from('trip_activities').delete().eq('id', activityId)
    await loadAll()
  }, [demoMode, loadAll])

  return {
    people, events, tasks, taskCompletions, lists, sources, recipes, mealPlan, houseProjects, stores, trips, loading, demoMode,
    writableSource,
    addEvent, updateEvent, deleteEvent,
    toggleTaskCompletion, addTask, updateTask, deleteTask,
    toggleListItem, addListItem, updateListItem, deleteListItem, dateKey,
    addPerson, updatePerson, deletePerson,
    addRecipe, deleteRecipe, addMealPlanEntry, deleteMealPlanEntry, addGroceryItems,
    addHouseProject, updateHouseProject, deleteHouseProject,
    addStore, updateStore, deleteStore,
    addTrip, updateTrip, deleteTrip, addTripActivity, updateTripActivity, deleteTripActivity,
  }
}
