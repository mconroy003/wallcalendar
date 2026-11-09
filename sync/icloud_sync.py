"""
Two-way Apple/iCloud Calendar sync via CalDAV.

Mirrors google_sync.py's push-then-pull structure and conflict policy
(local wins, because push runs first): push locally-made changes up before
pulling anything down, so a fresh edit never loses to a stale remote copy.

Push:
  pending_create  -> create a VEVENT, store the UID, mark synced
  pending_update  -> overwrite the existing VEVENT (looked up by UID)
  pending_delete  -> delete the VEVENT, then remove the local row
Pull:
  full window every run -- CalDAV has no equivalent of Google's syncToken
  here without also tracking per-event ctags, and iCloud's own calendars are
  small enough (one household's worth of events) that this is cheap.
  Rows still in a pending_* state are skipped -- local wins until pushed.

Auth is simpler than Google's OAuth: an Apple ID + an app-specific password
(generate one at https://appleid.apple.com under Sign-In and Security ->
App-Specific Passwords -- this requires two-factor authentication to
already be turned on for the Apple ID). No token refresh, no browser flow,
no client secret file -- just two environment variables.

CalDAV's own identity for an event is its iCalendar UID, which
`external_uid` (shared with the ICS/email sync paths) already holds, so
unlike Google there's no separate opaque event-id column to persist. The
`caldav` library's own by-UID lookup (`get_event_by_uid`) reliably got a
412 Precondition Failed back from iCloud specifically (confirmed against
a real account -- the exact same REPORT query shape that works for a
plain date-range search does not work with its extra uid-search
parameters), so lookups here instead reuse the exact same date-range
search that pull already does successfully, just filtered client-side by
UID.

Repeating events: one CalDAV resource holds a whole series (a master
VEVENT with an RRULE and EXDATEs, plus override VEVENTs carrying a
RECURRENCE-ID). Two local representations, picked per series on pull:

  * Master + exceptions (the app's own recurrence model, see
    src/lib/recurrence.js and migration 012) whenever the RRULE fits what
    the app's Repeat picker can express (_compact_rule). The master row
    carries source_id/external_uid/sync_state like any synced event; its
    exception rows (recurrence_id -> master) stay source-less and 'local',
    and are folded into the master's resource on push: a cancelled
    exception becomes an EXDATE, any other an override VEVENT. The app
    marks the master pending_update whenever one of its exceptions
    changes, so push always rewrites the series as a unit, and pull
    reconciles the exception rows against Apple's version while the
    master is synced.
  * One row per occurrence in the window otherwise, with external_uid
    "<UID>::<occurrence key>" (see _occurrence_key). Push edits such a
    series surgically -- an edit becomes an override for that one
    occurrence, a delete an EXDATE -- and never replaces the resource.

Either way, push never writes a single plain VEVENT over a series
resource (what it used to do, via the caldav library's
client-side-expanded copy), which silently wiped every other occurrence
on everyone's Apple devices.
"""

import os
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import caldav
import icalendar
import recurring_ical_events

OCCURRENCE_SEP = "::"

ICLOUD_URL = "https://caldav.icloud.com"

WINDOW_PAST_DAYS = 30
WINDOW_FUTURE_DAYS = 365


def _local_tz():
    """Same reasoning as google_sync.py's _local_tz: iCalendar all-day DATE
    values have no timezone of their own, so they only round-trip to the
    right day if anchored to the household's actual local time."""
    try:
        with open("/etc/timezone") as f:
            return ZoneInfo(f.read().strip())
    except Exception:
        return datetime.now().astimezone().tzinfo


def _client():
    username = os.environ.get("ICLOUD_USERNAME")
    password = os.environ.get("ICLOUD_APP_PASSWORD")
    if not username or not password:
        raise RuntimeError(
            "ICLOUD_USERNAME / ICLOUD_APP_PASSWORD not set -- see sync/.env.example"
        )
    return caldav.DAVClient(url=ICLOUD_URL, username=username, password=password, timeout=30)


def _calendar(source):
    return caldav.Calendar(client=_client(), url=source["caldav_url"])


def _window():
    now = datetime.now(timezone.utc)
    return now - timedelta(days=WINDOW_PAST_DAYS), now + timedelta(days=WINDOW_FUTURE_DAYS)


def _fetch_resources(calendar):
    """Every event resource overlapping the window, *unexpanded* -- i.e. the
    real stored data, safe to modify and save back. (expand=True hands back
    client-side-expanded single occurrences that still point at the series'
    URL; saving one of those overwrites the entire series.)"""
    start, end = _window()
    return calendar.search(start=start, end=end, event=True, expand=False)


def _find_by_uid(calendar, uid):
    """Look up a calendar resource by its iCalendar UID. See the module
    docstring -- this deliberately doesn't use the library's own
    get_event_by_uid, which 412s against iCloud."""
    for resource in _fetch_resources(calendar):
        for vevent in resource.icalendar_instance.walk("VEVENT"):
            if str(vevent.get("uid")) == uid:
                return resource
    return None


def _is_series(cal):
    return any(
        v.get("rrule") or v.get("rdate") or v.get("recurrence-id")
        for v in cal.walk("VEVENT")
    )


def _master(cal):
    for v in cal.walk("VEVENT"):
        if not v.get("recurrence-id"):
            return v
    return None


def _occurrence_key(value):
    """A stable string for an occurrence's original start (its RECURRENCE-ID):
    YYYYMMDD for all-day, a UTC YYYYMMDDTHHMMSSZ instant otherwise."""
    if not isinstance(value, datetime):
        return value.strftime("%Y%m%d")
    if value.tzinfo is None:
        value = value.replace(tzinfo=_local_tz())
    return value.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _parse_occurrence_key(key):
    if "T" in key:
        return datetime.strptime(key, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
    return datetime.strptime(key, "%Y%m%d").date()


def split_external_uid(external_uid):
    """-> (iCalendar UID, occurrence key or None)."""
    if external_uid and OCCURRENCE_SEP in external_uid:
        uid, key = external_uid.rsplit(OCCURRENCE_SEP, 1)
        return uid, key
    return external_uid, None


def _typed_like(master_dtstart, key):
    """The occurrence key as a value of the same kind as the master's DTSTART
    (date / zoned datetime / floating datetime), which is what EXDATE and
    RECURRENCE-ID must match for Apple to apply them."""
    original = _parse_occurrence_key(key)
    ref = master_dtstart.dt
    if not isinstance(ref, datetime):
        return original if not isinstance(original, datetime) else original.astimezone(_local_tz()).date()
    if not isinstance(original, datetime):
        original = datetime(original.year, original.month, original.day, tzinfo=_local_tz())
    if ref.tzinfo is None:
        return original.astimezone(_local_tz()).replace(tzinfo=None)
    return original.astimezone(ref.tzinfo)


def _drop_override(cal, key):
    for v in list(cal.subcomponents):
        if v.name == "VEVENT" and v.get("recurrence-id") and _occurrence_key(v["recurrence-id"].dt) == key:
            cal.subcomponents.remove(v)


def _set_fields(cal, vevent, event):
    """Write our row's title/location/notes/times onto `vevent` in place,
    leaving everything else on it (alarms, attendees, URL...) untouched."""
    for prop in ("summary", "location", "description", "dtstart", "dtend", "duration"):
        vevent.pop(prop, None)
    vevent.add("summary", event["title"])
    if event.get("location"):
        vevent.add("location", event["location"])
    if event.get("notes"):
        vevent.add("description", event["notes"])

    if event.get("all_day"):
        tz = _local_tz()
        start = datetime.fromisoformat(event["start_time"].replace("Z", "+00:00")).astimezone(tz)
        end_raw = event.get("end_time")
        end = datetime.fromisoformat(end_raw.replace("Z", "+00:00")).astimezone(tz) if end_raw else start
        # iCalendar all-day DTEND is exclusive (the day after the actual
        # last day), same convention Google uses -- shift forward by one to
        # translate from our own inclusive last-day storage.
        end_date = max(end.date(), start.date()) + timedelta(days=1)
        vevent.add("dtstart", start.date())
        vevent.add("dtend", end_date)
    else:
        # Bare UTC ("Z") timestamps round-trip fine on the calendar owner's
        # own device, but Apple's shared-calendar delegate view (what a
        # participant the calendar was shared *with* actually sees) doesn't
        # reliably resolve them to local time -- confirmed live: the same
        # event showed correct times on the owner's Apple Calendar but as
        # all-day on the invited household member's. Expressing the time in
        # the household's own zone with an explicit VTIMEZONE block is what
        # Apple's own Calendar app itself writes, and renders correctly for
        # both the owner and anyone the calendar is shared with.
        tz = _local_tz()
        if not any(str(t.get("tzid")) == str(tz) for t in cal.walk("VTIMEZONE")):
            cal.subcomponents.insert(0, icalendar.Timezone.from_tzid(str(tz)))
        start = datetime.fromisoformat(event["start_time"].replace("Z", "+00:00")).astimezone(tz)
        end_raw = event.get("end_time") or event["start_time"]
        end = datetime.fromisoformat(end_raw.replace("Z", "+00:00")).astimezone(tz)
        vevent.add("dtstart", start)
        vevent.add("dtend", end)


def _to_ical(event):
    """Our row -> a brand-new VEVENT iCalendar object, as raw ICS text.
    Only for creates -- updates edit the stored resource in place."""
    cal = icalendar.Calendar()
    cal.add("prodid", "-//Wall Calendar//sync//EN")
    cal.add("version", "2.0")
    vevent = icalendar.Event()
    vevent.add("uid", event.get("external_uid") or event["id"])
    _set_fields(cal, vevent, event)
    cal.add_component(vevent)
    return cal.to_ical().decode("utf-8")


def _bump_sequence(vevent):
    seq = int(vevent.pop("sequence", 0) or 0)
    vevent.add("sequence", seq + 1)
    vevent.pop("dtstamp", None)
    vevent.add("dtstamp", datetime.now(timezone.utc))


# ---- the app's compact recurrence rule <-> iCalendar RRULE -----------------
# Must stay in step with src/lib/recurrence.js: _compact_rule has to produce
# byte-for-byte what formatRecurrenceRule would, or every pull would see the
# master as "changed" and rewrite it.

_DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"]  # recurrence.js order
_FREQS = ("DAILY", "WEEKLY", "MONTHLY", "YEARLY")


def _until_local_date(until, dtstart):
    """An RRULE UNTIL -> the app's UNTIL (a local calendar date meaning
    "through the end of that day")."""
    if not isinstance(until, datetime):
        return until
    tz = _local_tz()
    local = until.astimezone(tz) if until.tzinfo else until
    last = local.date()
    if isinstance(dtstart, datetime):
        start_local = dtstart.astimezone(tz) if dtstart.tzinfo else dtstart
        # UNTIL before that day's occurrence time excludes it in iCalendar,
        # but the app's end-of-day UNTIL would include it.
        if local.time() < start_local.time():
            last -= timedelta(days=1)
    return last


def _compact_rule(master):
    """A master VEVENT's RRULE -> the app's compact rule string, or None if
    it uses anything the app's Repeat picker can't express (e.g. "second
    Tuesday of the month"), in which case the series is pulled as one row
    per occurrence instead."""
    if master.get("rdate") or not master.get("rrule"):
        return None
    rrule = master["rrule"]
    if isinstance(rrule, list):
        if len(rrule) != 1:
            return None
        rrule = rrule[0]
    parts = {k.upper(): (v if isinstance(v, list) else [v]) for k, v in rrule.items()}
    if set(parts) - {"FREQ", "INTERVAL", "BYDAY", "UNTIL", "COUNT", "WKST", "BYMONTHDAY", "BYMONTH"}:
        return None
    freq = str(parts["FREQ"][0]).upper()
    if freq not in _FREQS:
        return None
    interval = max(1, int(parts.get("INTERVAL", [1])[0] or 1))
    dtstart = master["dtstart"].dt

    byday = None
    if "BYDAY" in parts:
        codes = [str(c).upper() for c in parts["BYDAY"]]
        if freq != "WEEKLY" or any(c not in _DAY_CODES for c in codes):
            return None
        byday = sorted({_DAY_CODES.index(c) for c in codes})
    # Apple sometimes spells out the implied day/month explicitly.
    if "BYMONTHDAY" in parts and (
        freq not in ("MONTHLY", "YEARLY") or [int(x) for x in parts["BYMONTHDAY"]] != [dtstart.day]
    ):
        return None
    if "BYMONTH" in parts and (freq != "YEARLY" or [int(x) for x in parts["BYMONTH"]] != [dtstart.month]):
        return None
    if "WKST" in parts and str(parts["WKST"][0]).upper() != "SU" and interval > 1 and byday and len(byday) > 1:
        return None  # week boundaries would differ from the app's Sunday-start weeks

    out = [f"FREQ={freq}", f"INTERVAL={interval}"]
    if byday:
        out.append("BYDAY=" + ",".join(_DAY_CODES[i] for i in byday))
    if "UNTIL" in parts:
        out.append("UNTIL=" + _until_local_date(parts["UNTIL"][0], dtstart).isoformat())
    elif "COUNT" in parts:
        out.append(f"COUNT={int(parts['COUNT'][0])}")
    return ";".join(out)


def _rrule_for(compact, dtstart):
    parts = dict(p.split("=", 1) for p in compact.split(";") if "=" in p)
    rule = {"FREQ": parts["FREQ"], "INTERVAL": int(parts.get("INTERVAL", 1))}
    if parts.get("BYDAY"):
        rule["BYDAY"] = parts["BYDAY"].split(",")
    if parts.get("UNTIL"):
        until = date.fromisoformat(parts["UNTIL"])
        if isinstance(dtstart, datetime):
            # RFC 5545 wants a UTC UNTIL alongside a zoned DTSTART.
            until = datetime(until.year, until.month, until.day, 23, 59, 59,
                             tzinfo=_local_tz()).astimezone(timezone.utc)
        rule["UNTIL"] = until
    elif parts.get("COUNT"):
        rule["COUNT"] = int(parts["COUNT"])
    return icalendar.vRecur(rule)


def _exception_key(exc, all_day):
    """A local exception row's occurrence key, comparable to
    _occurrence_key of the matching RECURRENCE-ID/EXDATE."""
    original = datetime.fromisoformat(exc["recurrence_original_start"].replace("Z", "+00:00"))
    if all_day:
        return original.astimezone(_local_tz()).strftime("%Y%m%d")
    return _occurrence_key(original)


def _key_to_original_iso(key):
    value = _parse_occurrence_key(key)
    if not isinstance(value, datetime):
        value = datetime(value.year, value.month, value.day, tzinfo=_local_tz())
    return value.isoformat()


def _write_series(cal, event, exceptions):
    """Make `cal` hold the series described by a master row + its exception
    rows, editing the stored VEVENTs in place where they exist so alarms
    and anything else on them survive."""
    master = _master(cal)
    if master is None:
        master = icalendar.Event()
        master.add("uid", event.get("external_uid") or event["id"])
        cal.add_component(master)
    _set_fields(cal, master, event)
    for prop in ("rrule", "exdate", "rdate"):
        master.pop(prop, None)
    master.add("rrule", _rrule_for(event["recurrence_rule"], master["dtstart"].dt))

    overrides = {}
    for exc in exceptions:
        key = _exception_key(exc, bool(event.get("all_day")))
        if exc.get("recurrence_cancelled"):
            master.add("exdate", _typed_like(master["dtstart"], key))
        else:
            overrides[key] = exc

    stored = {
        _occurrence_key(v["recurrence-id"].dt): v
        for v in cal.walk("VEVENT") if v.get("recurrence-id")
    }
    for key, vevent in stored.items():
        if key not in overrides:
            cal.subcomponents.remove(vevent)
    for key, exc in overrides.items():
        vevent = stored.get(key)
        if vevent is None:
            vevent = icalendar.Event()
            vevent.add("uid", str(master["uid"]))
            vevent.add("recurrence-id", _typed_like(master["dtstart"], key))
            cal.add_component(vevent)
        _set_fields(cal, vevent, exc)
        _bump_sequence(vevent)
    _bump_sequence(master)


def _new_calendar():
    cal = icalendar.Calendar()
    cal.add("prodid", "-//Wall Calendar//sync//EN")
    cal.add("version", "2.0")
    return cal


def _apply_update(resource, event):
    """Push one non-series row's edit into its stored resource. Returns an
    error string if it refused (nothing written), else None."""
    cal = resource.icalendar_instance
    uid, key = split_external_uid(event["external_uid"])

    if key is None:
        vevent = _master(cal)
        if vevent is None:
            return "event's main entry is missing -- edit it in Apple Calendar"
        if _is_series(cal):
            # Only reachable for a master row whose Repeat was just turned
            # off in the app: the row stands for the whole resource, so the
            # series really does become this one plain event.
            for v in list(cal.subcomponents):
                if v.name == "VEVENT" and v.get("recurrence-id"):
                    cal.subcomponents.remove(v)
            for prop in ("rrule", "exdate", "rdate"):
                vevent.pop(prop, None)
        _set_fields(cal, vevent, event)
        _bump_sequence(vevent)
    else:
        master = _master(cal)
        if master is None:
            return "repeating event's main entry is missing -- edit it in Apple Calendar"
        _drop_override(cal, key)
        override = icalendar.Event()
        override.add("uid", uid)
        override.add("recurrence-id", _typed_like(master["dtstart"], key))
        _set_fields(cal, override, event)
        _bump_sequence(override)
        cal.add_component(override)

    resource.data = cal.to_ical().decode("utf-8")
    resource.save()
    return None


def _apply_delete(resource, event):
    """Push one row's delete. Returns an error string if it refused."""
    _, key = split_external_uid(event["external_uid"])
    if key is None:
        # A plain event, or a master row -- either way the row stands for
        # the whole resource.
        resource.delete()
        return None

    cal = resource.icalendar_instance
    master = _master(cal)
    if master is None:
        return "repeating event's main entry is missing -- delete it in Apple Calendar"
    _drop_override(cal, key)
    master.add("exdate", _typed_like(master["dtstart"], key))
    _bump_sequence(master)
    resource.data = cal.to_ical().decode("utf-8")
    resource.save()
    return None


def _from_ical(vevent, source, household_id):
    """A parsed VEVENT component -> our row. Returns None to skip."""
    uid = str(vevent.get("uid", ""))
    if not uid:
        return None

    dtstart_prop = vevent.get("dtstart")
    if not dtstart_prop:
        return None
    dtstart = dtstart_prop.dt
    all_day = not isinstance(dtstart, datetime)

    if all_day:
        tz = _local_tz()
        start_time = datetime(dtstart.year, dtstart.month, dtstart.day, tzinfo=tz)
        dtend_prop = vevent.get("dtend")
        if dtend_prop:
            # Undo the exclusive-end-date convention back to our inclusive
            # one, same as google_sync.py's _from_google.
            last_day = dtend_prop.dt - timedelta(days=1)
            last_day = max(last_day, dtstart)
            end_time = datetime(last_day.year, last_day.month, last_day.day, 23, 59, tzinfo=tz)
        else:
            end_time = None
    else:
        start_time = dtstart
        dtend_prop = vevent.get("dtend")
        end_time = dtend_prop.dt if dtend_prop else None

    return {
        "household_id": household_id,
        "source_id": source["id"],
        "external_uid": uid,
        "title": str(vevent.get("summary", "")) or "(untitled event)",
        "location": str(vevent.get("location", "")) or None,
        "notes": str(vevent.get("description", "")) or None,
        "start_time": start_time.isoformat(),
        "end_time": end_time.isoformat() if end_time else None,
        "all_day": all_day,
        "recurrence_rule": None,
        "sync_state": "synced",
    }


_TIME_FIELDS = ("start_time", "end_time", "recurrence_original_start")


def _same_value(field, a, b):
    if a in (None, "") and b in (None, ""):
        return True
    if field in _TIME_FIELDS and a and b:
        # Postgres hands timestamptz back normalized to UTC while ours are in
        # local time, so compare instants rather than strings.
        parse = lambda v: datetime.fromisoformat(v.replace("Z", "+00:00"))
        return parse(a) == parse(b)
    return a == b


def row_unchanged(existing, row):
    """True if writing `row` over `existing` wouldn't change anything.

    Every write to `events` fans out over Realtime to every open client, each
    of which reloads the whole household's data -- so with sync running every
    30s, rewriting identical rows is what blew through the Supabase egress
    quota. Only write when something actually changed."""
    return all(_same_value(k, existing.get(k), v) for k, v in row.items())


def _exceptions_of(supabase, master_id):
    return supabase.table("events").select("*").eq("recurrence_id", master_id).execute().data


def push_pending(supabase, household_id, source):
    """Send locally-made changes up to iCloud. Returns a count of what moved."""
    pending = (
        supabase.table("events")
        .select("*")
        .eq("household_id", household_id)
        .eq("source_id", source["id"])
        .in_("sync_state", ["pending_create", "pending_update", "pending_delete"])
        .execute()
        .data
    )
    if not pending:
        return 0  # the common case -- don't even connect to iCloud for it

    calendar = _calendar(source)
    pushed = 0

    for event in pending:
        state = event["sync_state"]
        is_series = bool(event.get("recurrence_rule"))
        try:
            if state == "pending_create":
                uid = event.get("external_uid") or event["id"]
                row = {**event, "external_uid": uid}
                if is_series:
                    cal = _new_calendar()
                    _write_series(cal, row, _exceptions_of(supabase, event["id"]))
                    calendar.add_event(cal.to_ical().decode("utf-8"))
                else:
                    calendar.add_event(_to_ical(row))
                supabase.table("events").update({
                    "external_uid": uid,
                    "sync_state": "synced",
                    "last_error": None,
                }).eq("id", event["id"]).execute()

            elif state == "pending_update":
                if not event.get("external_uid"):
                    # Edited before its create ever landed -- treat as a create.
                    supabase.table("events").update(
                        {"sync_state": "pending_create"}
                    ).eq("id", event["id"]).execute()
                    continue
                remote = _find_by_uid(calendar, split_external_uid(event["external_uid"])[0])
                refused = None
                if remote and is_series:
                    cal = remote.icalendar_instance
                    _write_series(cal, event, _exceptions_of(supabase, event["id"]))
                    remote.data = cal.to_ical().decode("utf-8")
                    remote.save()
                elif remote:
                    refused = _apply_update(remote, event)
                # On a refusal, flip back to synced anyway so the next pull
                # restores Apple's version instead of retrying every 30s.
                supabase.table("events").update({
                    "sync_state": "synced", "last_error": refused,
                }).eq("id", event["id"]).execute()
                if refused:
                    print(f"[push refused] {event['title']}: {refused}")
                    continue

            elif state == "pending_delete":
                refused = None
                if event.get("external_uid"):
                    remote = _find_by_uid(calendar, split_external_uid(event["external_uid"])[0])
                    # None means it's already gone on Apple's side -- the
                    # outcome we wanted anyway.
                    if remote:
                        refused = _apply_delete(remote, event)
                if refused:
                    supabase.table("events").update({
                        "sync_state": "synced", "last_error": refused,
                    }).eq("id", event["id"]).execute()
                    print(f"[push refused] {event['title']}: {refused}")
                    continue
                # Cascade removes a master's exception rows too.
                supabase.table("events").delete().eq("id", event["id"]).execute()

            pushed += 1

        except Exception as exc:
            supabase.table("events").update(
                {"last_error": str(exc)[:500]}
            ).eq("id", event["id"]).execute()
            print(f"[push error] {event['title']}: {exc}")

    return pushed


def _series_from_ical(cal, source, household_id):
    """A series resource -> (master row, {occurrence key: override row, or
    None for a cancelled occurrence}), or None if the app can't represent
    its rule."""
    master = _master(cal)
    if master is None:
        return None
    rule = _compact_rule(master)
    if rule is None:
        return None
    master_row = _from_ical(master, source, household_id)
    if master_row is None:
        return None
    master_row["recurrence_rule"] = rule

    occurrences = {}
    exdates = master.get("exdate")
    for prop in (exdates if isinstance(exdates, list) else [exdates] if exdates else []):
        for d in prop.dts:
            occurrences[_occurrence_key(d.dt)] = None
    for vevent in cal.walk("VEVENT"):
        if not vevent.get("recurrence-id"):
            continue
        key = _occurrence_key(vevent["recurrence-id"].dt)
        if str(vevent.get("status", "")).upper() == "CANCELLED":
            occurrences[key] = None
        else:
            occurrences[key] = _from_ical(vevent, source, household_id)
    return master_row, occurrences


def remote_rows_for(resources, source, household_id):
    """Unexpanded CalDAV resources -> (rows, series).

    rows: {external_uid: row} for plain events, plus one row per occurrence
          (keyed "<UID>::<occurrence key>") of any series the app can't
          represent.
    series: {UID: (master row, occurrences)} for every series it can --
          see _series_from_ical."""
    start, end = _window()
    rows, series = {}, {}
    for resource in resources:
        cal = resource.icalendar_instance
        if not _is_series(cal):
            for vevent in cal.walk("VEVENT"):
                row = _from_ical(vevent, source, household_id)
                if row:
                    rows[row["external_uid"]] = row
            continue
        parsed = _series_from_ical(cal, source, household_id)
        if parsed:
            series[parsed[0]["external_uid"]] = parsed
            continue
        for occ in recurring_ical_events.of(cal).between(start, end):
            row = _from_ical(occ, source, household_id)
            if not row:
                continue
            original = occ["recurrence-id"].dt if occ.get("recurrence-id") else occ["dtstart"].dt
            row["external_uid"] = f"{row['external_uid']}{OCCURRENCE_SEP}{_occurrence_key(original)}"
            rows[row["external_uid"]] = row
    return rows, series


def _reconcile_exceptions(supabase, household_id, master_id, master_row, person_id, occurrences, current):
    """Make a synced master's exception rows match Apple's EXDATEs/overrides.
    Only writes what differs. Returns how many rows it touched."""
    touched = 0
    by_key = {}
    for exc in current:
        key = _exception_key(exc, master_row["all_day"])
        if key in by_key:  # duplicate exception for one occurrence
            supabase.table("events").delete().eq("id", exc["id"]).execute()
            touched += 1
            continue
        by_key[key] = exc

    for key, remote in occurrences.items():
        if remote is None:
            row = {"recurrence_cancelled": True}
        else:
            row = {"recurrence_cancelled": False}
            row.update({k: remote[k] for k in ("title", "location", "notes", "start_time", "end_time", "all_day")})
        exc = by_key.pop(key, None)
        if exc:
            if row_unchanged(exc, row):
                continue
            supabase.table("events").update(row).eq("id", exc["id"]).execute()
        else:
            original = _key_to_original_iso(key)
            supabase.table("events").insert({
                "household_id": household_id,
                "recurrence_id": master_id,
                "recurrence_original_start": original,
                "person_id": person_id,
                "source_id": None,
                "sync_state": "local",
                "title": master_row["title"],
                "start_time": original,
                "all_day": master_row["all_day"],
                **row,
            }).execute()
        touched += 1

    for exc in by_key.values():
        supabase.table("events").delete().eq("id", exc["id"]).execute()
        touched += 1
    return touched


def pull_remote(supabase, household_id, source):
    """Bring iCloud's changes down."""
    calendar = _calendar(source)
    remote_rows, remote_series = remote_rows_for(_fetch_resources(calendar), source, household_id)
    pulled = 0
    # CalDAV's date_search just silently omits an event once it's deleted --
    # unlike Google's API, which hands back an explicit "cancelled" tombstone
    # in its sync feed -- so detecting a deletion means noticing its UID has
    # dropped out of this result set entirely, not reacting to any single
    # item in it.
    # One read of everything we already have for this source, instead of a
    # lookup per event.
    existing_rows = (
        supabase.table("events")
        .select("*")
        .eq("source_id", source["id"])
        .execute()
        .data
    )
    existing_by_uid = {r["external_uid"]: r for r in existing_rows if r.get("external_uid")}

    # Exception rows carry no source_id, so fetch them by master -- one
    # query, and only when there's a synced series at all.
    exceptions_by_master = {}
    master_ids = [r["id"] for r in existing_rows if r.get("recurrence_rule")]
    if master_ids:
        for exc in supabase.table("events").select("*").in_("recurrence_id", master_ids).execute().data:
            exceptions_by_master.setdefault(exc["recurrence_id"], []).append(exc)

    seen_uids = set(remote_rows) | set(remote_series)

    for uid, row in remote_rows.items():
        existing = existing_by_uid.get(uid)
        # Don't clobber a local edit that hasn't been pushed yet -- same
        # rule as google_sync.py's pull_remote.
        if existing and existing["sync_state"] != "synced":
            continue

        # person_id is deliberately absent from `row` and only ever set
        # here on first insert, defaulting to the source's assigned
        # person -- see the identical note in google_sync.py. CalDAV has
        # no concept of "which household member", so an update must
        # never touch it, or every pull would stomp a person
        # reassignment made in the app back to this source's default.
        if existing:
            if row_unchanged(existing, row):
                continue
            supabase.table("events").update(row).eq("id", existing["id"]).execute()
            if existing.get("recurrence_rule"):
                # Stopped repeating on Apple's side -- its exceptions are moot.
                supabase.table("events").delete().eq("recurrence_id", existing["id"]).execute()
        else:
            supabase.table("events").insert({**row, "person_id": source.get("person_id")}).execute()
        pulled += 1

    for uid, (master_row, occurrences) in remote_series.items():
        existing = existing_by_uid.get(uid)
        if existing and existing["sync_state"] != "synced":
            continue  # local wins until pushed -- exceptions included
        if existing:
            master_id, person_id = existing["id"], existing.get("person_id")
            if not row_unchanged(existing, master_row):
                supabase.table("events").update(master_row).eq("id", master_id).execute()
                pulled += 1
        else:
            person_id = source.get("person_id")
            inserted = supabase.table("events").insert({**master_row, "person_id": person_id}).execute().data
            master_id = inserted[0]["id"]
            pulled += 1
        pulled += _reconcile_exceptions(
            supabase, household_id, master_id, master_row, person_id,
            occurrences, exceptions_by_master.get(master_id, []),
        )

    # Anything already synced from this source that didn't show up above was
    # deleted on Apple's side -- remove our copy (a master's exceptions go
    # with it, by cascade). sync_state == 'synced' is the same "no unpushed
    # local change" guard used above, just applied in the other direction:
    # a pending_* row is deliberately left alone (local wins until it's
    # pushed), so this can't clobber an in-flight local edit or delete.
    for row in existing_by_uid.values():
        if row["sync_state"] == "synced" and row["external_uid"] not in seen_uids:
            supabase.table("events").delete().eq("id", row["id"]).execute()

    supabase.table("calendar_sources").update({
        "last_synced_at": datetime.now(timezone.utc).isoformat(), "sync_error": None,
    }).eq("id", source["id"]).execute()

    return pulled


def sync_icloud_sources(supabase, household_id):
    sources = (
        supabase.table("calendar_sources")
        .select("*")
        .eq("household_id", household_id)
        .eq("kind", "icloud")
        .execute()
        .data
    )

    for source in sources:
        if not source.get("caldav_url"):
            print(f"[skip] {source['label']}: no caldav_url set")
            continue
        try:
            pushed = push_pending(supabase, household_id, source) if source.get("writable") else 0
            pulled = pull_remote(supabase, household_id, source)
            print(f"[ok] {source['label']}: pushed {pushed}, pulled {pulled}")
        except Exception as exc:
            supabase.table("calendar_sources").update(
                {"sync_error": str(exc)[:500]}
            ).eq("id", source["id"]).execute()
            print(f"[error] {source['label']}: {exc}")
