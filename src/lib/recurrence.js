// Recurrence rules: a compact subset of iCalendar RRULE syntax, e.g.
// "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=2027-06-01" or
// "FREQ=MONTHLY;INTERVAL=1;COUNT=12". Only what the editor's simple preset
// picker can produce is supported: FREQ, INTERVAL, BYDAY (weekly only),
// and an optional UNTIL or COUNT (mutually exclusive; neither means
// "repeats forever", bounded only by the caller's own fetch window).
//
// A rule object: { freq, interval, byDay: number[]|null, until: Date|null,
// count: number|null }. byDay uses Date#getDay() numbering (0=Sun..6=Sat).

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function pad(n) { return String(n).padStart(2, '0') }

function formatDateOnly(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Parsed as end-of-day local time so an occurrence anywhere on that
// calendar day (any time-of-day) is still included.
function parseDateOnly(str) {
  const [y, m, d] = str.split('-').map(Number)
  if (!y || !m || !d) return null
  const date = new Date(y, m - 1, d, 23, 59, 59, 999)
  return Number.isNaN(date.getTime()) ? null : date
}

function startOfDay(d) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

function addDays(date, days) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function withTimeOf(date, template) {
  const d = new Date(date)
  d.setHours(template.getHours(), template.getMinutes(), template.getSeconds(), template.getMilliseconds())
  return d
}

// Adds whole months while keeping the same day-of-month; returns null if
// that day doesn't exist in the target month (Feb 31, Feb 29 non-leap) --
// the JS Date constructor would otherwise silently roll it into the next
// month instead of raising, which the caller must treat as "no occurrence
// this period," not "shift the date."
function addMonthsSameDay(date, months) {
  const targetDay = date.getDate()
  const d = new Date(
    date.getFullYear(), date.getMonth() + months, targetDay,
    date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds()
  )
  return d.getDate() === targetDay ? d : null
}

export function parseRecurrenceRule(ruleString) {
  if (!ruleString) return null
  const parts = {}
  for (const chunk of ruleString.split(';')) {
    if (!chunk) continue
    const idx = chunk.indexOf('=')
    if (idx === -1) continue
    parts[chunk.slice(0, idx)] = chunk.slice(idx + 1)
  }
  if (!parts.FREQ) return null
  const count = parts.COUNT ? parseInt(parts.COUNT, 10) : null
  return {
    freq: parts.FREQ,
    interval: parts.INTERVAL ? Math.max(1, parseInt(parts.INTERVAL, 10) || 1) : 1,
    byDay: parts.BYDAY
      ? parts.BYDAY.split(',').map(c => DAY_CODES.indexOf(c)).filter(i => i >= 0)
      : null,
    // UNTIL and COUNT are mutually exclusive; UNTIL wins if a rule
    // somehow carries both (shouldn't happen from formatRecurrenceRule).
    until: parts.UNTIL ? parseDateOnly(parts.UNTIL) : null,
    count: parts.UNTIL ? null : (count && count > 0 ? count : null),
  }
}

export function formatRecurrenceRule(rule) {
  if (!rule || !rule.freq) return null
  const parts = [`FREQ=${rule.freq}`, `INTERVAL=${Math.max(1, rule.interval || 1)}`]
  if (rule.freq === 'WEEKLY' && rule.byDay && rule.byDay.length) {
    parts.push(`BYDAY=${rule.byDay.slice().sort((a, b) => a - b).map(i => DAY_CODES[i]).join(',')}`)
  }
  if (rule.until) {
    parts.push(`UNTIL=${formatDateOnly(rule.until)}`)
  } else if (rule.count) {
    parts.push(`COUNT=${rule.count}`)
  }
  return parts.join(';')
}

export function describeRecurrenceRule(rule) {
  if (!rule) return null
  const freqWord = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[rule.freq] || 'day'
  let text = rule.interval > 1 ? `Every ${rule.interval} ${freqWord}s` : `Every ${freqWord}`
  if (rule.freq === 'WEEKLY' && rule.byDay && rule.byDay.length) {
    text += ` on ${rule.byDay.slice().sort((a, b) => a - b).map(i => DAY_NAMES_SHORT[i]).join(', ')}`
  }
  if (rule.until) {
    text += ` until ${rule.until.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`
  } else if (rule.count) {
    text += `, ${rule.count} time${rule.count === 1 ? '' : 's'}`
  }
  return text
}

// Every occurrence of `rule` (anchored at seriesStart/seriesEnd -- the
// master row's own start_time/end_time) that falls within
// [rangeStart, rangeEnd], as { start, end } Date pairs. `until`/`count`
// bound the series itself; `rangeStart`/`rangeEnd` just bound what this
// call bothers returning -- occurrences before/after the range still
// count against `until`/`count` since they're still part of the series.
export function generateOccurrences(rule, seriesStart, seriesEnd, rangeStart, rangeEnd, { hardCap = 3660 } = {}) {
  if (!rule) return []
  const results = []
  let validCount = 0

  function occurrenceEnd(occStart) {
    if (!seriesEnd) return null
    // Rebuilt from whole-day offset + wall-clock time-of-day, not raw ms
    // arithmetic, so a recurring event that straddles a DST transition on
    // some occurrences keeps its intended local start/end time on all of
    // them instead of drifting by an hour.
    const dayOffset = Math.round((startOfDay(seriesEnd).getTime() - startOfDay(seriesStart).getTime()) / 86400000)
    return withTimeOf(addDays(occStart, dayOffset), seriesEnd)
  }

  // Returns 'stop' when no later candidate could possibly matter either
  // (past `until`/`count`, or past rangeEnd since candidates are generated
  // in non-decreasing order) -- callers break their loop on 'stop'.
  function consider(occStart) {
    if (occStart < seriesStart) return 'ok' // before the series even starts; not a real occurrence
    if (rule.until && occStart > rule.until) return 'stop'
    if (rule.count && validCount >= rule.count) return 'stop'
    validCount++
    if (occStart > rangeEnd) return 'stop'
    if (occStart >= rangeStart) results.push({ start: occStart, end: occurrenceEnd(occStart) })
    return 'ok'
  }

  if (rule.freq === 'DAILY') {
    for (let k = 0; k <= hardCap; k++) {
      if (consider(addDays(seriesStart, k * rule.interval)) === 'stop') break
    }
  } else if (rule.freq === 'WEEKLY') {
    const days = (rule.byDay && rule.byDay.length ? rule.byDay : [seriesStart.getDay()]).slice().sort((a, b) => a - b)
    const weekStart0 = addDays(seriesStart, -seriesStart.getDay())
    outer:
    for (let w = 0; w <= hardCap; w++) {
      if (w % rule.interval !== 0) continue
      for (const dayIdx of days) {
        const occStart = withTimeOf(addDays(weekStart0, w * 7 + dayIdx), seriesStart)
        if (consider(occStart) === 'stop') break outer
      }
    }
  } else if (rule.freq === 'MONTHLY') {
    for (let k = 0; k <= hardCap; k++) {
      const occStart = addMonthsSameDay(seriesStart, k * rule.interval)
      if (occStart === null) continue // this month doesn't have that day of month -- skip, don't count
      if (consider(occStart) === 'stop') break
    }
  } else if (rule.freq === 'YEARLY') {
    for (let k = 0; k <= hardCap; k++) {
      const occStart = addMonthsSameDay(seriesStart, k * rule.interval * 12)
      if (occStart === null) continue // Feb 29 in a non-leap year -- skip, don't count
      if (consider(occStart) === 'stop') break
    }
  }

  return results
}

// How many valid occurrences of `rule` fall strictly before `cutoff`.
export function occurrenceCountBefore(rule, seriesStart, cutoff) {
  const justBefore = new Date(cutoff.getTime() - 1000)
  return generateOccurrences(rule, seriesStart, null, seriesStart, justBefore).length
}

export function isFirstOccurrence(rule, seriesStart, occurrenceStart) {
  return Math.abs(occurrenceStart.getTime() - seriesStart.getTime()) < 1000
}

// The old master, truncated to keep only what comes strictly before
// `splitStart` -- used when a "this and following" edit/delete splits a
// series in two.
export function truncateRuleBefore(rule, seriesStart, splitStart) {
  const next = { ...rule }
  if (rule.count != null) {
    next.count = occurrenceCountBefore(rule, seriesStart, splitStart)
    next.until = null
  } else {
    // UNTIL only round-trips at day granularity (formatRecurrenceRule
    // writes YYYY-MM-DD; parseRecurrenceRule reads it back as that day's
    // 23:59:59.999) -- since each freq produces at most one occurrence per
    // calendar day (same time-of-day as seriesStart), the day *before*
    // splitStart is the latest cutoff that still round-trips to reliably
    // exclude splitStart itself. Cutting off at splitStart minus one
    // second instead would silently re-include it once serialized, since
    // that instant reformats to the same day as splitStart.
    const cutoff = new Date(startOfDay(splitStart).getTime() - 1)
    next.until = rule.until && rule.until < cutoff ? rule.until : cutoff
    next.count = null
  }
  return formatRecurrenceRule(next)
}

// The rule for a new master picking up the series from `splitStart`
// onward (same freq/interval/byDay; COUNT recomputed for what remains).
// `splitStart` is itself a real occurrence of `rule`, so anchoring the new
// master there preserves week-parity for INTERVAL>1 weekly rules.
export function remainderRule(rule, seriesStart, splitStart) {
  const next = { ...rule }
  if (rule.count != null) {
    const consumed = occurrenceCountBefore(rule, seriesStart, splitStart)
    next.count = Math.max(1, rule.count - consumed)
  }
  return formatRecurrenceRule(next)
}

// A generated occurrence's synthetic id -- there's no real DB row for it
// unless/until an exception is created against it.
function virtualId(masterId, occurrenceStartISO) {
  return `${masterId}::${occurrenceStartISO}`
}

export function parseVirtualId(id) {
  const idx = typeof id === 'string' ? id.indexOf('::') : -1
  if (idx === -1) return null
  return { masterId: id.slice(0, idx), originalStartISO: id.slice(idx + 2) }
}

// Expands raw DB rows (plain events, recurring masters, and per-occurrence
// exceptions, exactly as fetched) into the flat array every view already
// expects. Pure function, no I/O -- App.jsx/WeekView.jsx/ScheduleView.jsx
// need no changes since the shape of each item matches a normal event,
// plus recurrence_master_id/recurrence_original_start/is_virtual.
export function expandRecurringEvents(rawRows, rangeStart, rangeEnd) {
  const plain = []
  const masters = []
  // Keyed by master id -> Map(occurrence timestamp (ms) -> exception row).
  // Matching by parsed timestamp rather than raw ISO string avoids false
  // mismatches from Postgres/PostgREST's timestamptz string formatting
  // (e.g. "+00:00" vs "Z", trailing zero differences) not matching
  // toISOString()'s exact format.
  const exceptionsByMaster = new Map()

  for (const row of rawRows) {
    if (row.recurrence_id) {
      if (!exceptionsByMaster.has(row.recurrence_id)) exceptionsByMaster.set(row.recurrence_id, new Map())
      exceptionsByMaster.get(row.recurrence_id).set(new Date(row.recurrence_original_start).getTime(), row)
    } else if (row.recurrence_rule) {
      masters.push(row)
    } else {
      plain.push(row)
    }
  }

  const result = plain.slice()

  for (const master of masters) {
    const rule = parseRecurrenceRule(master.recurrence_rule)
    if (!rule) continue
    const seriesStart = new Date(master.start_time)
    const seriesEnd = master.end_time ? new Date(master.end_time) : null
    const exceptions = exceptionsByMaster.get(master.id) || new Map()

    for (const occ of generateOccurrences(rule, seriesStart, seriesEnd, rangeStart, rangeEnd)) {
      const exception = exceptions.get(occ.start.getTime())
      if (exception) {
        if (!exception.recurrence_cancelled) {
          result.push({ ...exception, recurrence_master_id: master.id, recurrence_rule: master.recurrence_rule, is_virtual: false })
        }
        continue
      }
      const originalStartISO = occ.start.toISOString()
      result.push({
        ...master,
        id: virtualId(master.id, originalStartISO),
        start_time: originalStartISO,
        end_time: occ.end ? occ.end.toISOString() : null,
        recurrence_master_id: master.id,
        recurrence_original_start: originalStartISO,
        recurrence_rule: master.recurrence_rule,
        is_virtual: true,
      })
    }
  }

  return result
}
