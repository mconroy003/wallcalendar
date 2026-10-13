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
"""

import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import caldav
import icalendar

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
    return caldav.DAVClient(url=ICLOUD_URL, username=username, password=password)


def _calendar(source):
    return caldav.Calendar(client=_client(), url=source["caldav_url"])


def _find_by_uid(calendar, uid):
    """Look up a calendar object by its iCalendar UID. See the module
    docstring -- this deliberately doesn't use the library's own
    get_event_by_uid, which 412s against iCloud."""
    window_start = datetime.now(timezone.utc) - timedelta(days=WINDOW_PAST_DAYS)
    window_end = datetime.now(timezone.utc) + timedelta(days=WINDOW_FUTURE_DAYS)
    for result in calendar.date_search(start=window_start, end=window_end, expand=True):
        for vevent in result.icalendar_instance.walk("VEVENT"):
            if str(vevent.get("uid")) == uid:
                return result
    return None


def _to_ical(event):
    """Our row -> a VEVENT iCalendar component, as raw ICS text."""
    cal = icalendar.Calendar()
    cal.add("prodid", "-//Wall Calendar//sync//EN")
    cal.add("version", "2.0")

    vevent = icalendar.Event()
    vevent.add("uid", event.get("external_uid") or event["id"])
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
        cal.add_component(icalendar.Timezone.from_tzid(str(tz)))
        start = datetime.fromisoformat(event["start_time"].replace("Z", "+00:00")).astimezone(tz)
        end_raw = event.get("end_time") or event["start_time"]
        end = datetime.fromisoformat(end_raw.replace("Z", "+00:00")).astimezone(tz)
        vevent.add("dtstart", start)
        vevent.add("dtend", end)

    cal.add_component(vevent)
    return cal.to_ical().decode("utf-8")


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
        "sync_state": "synced",
    }


_TIME_FIELDS = ("start_time", "end_time")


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


def push_pending(supabase, household_id, source):
    """Send locally-made changes up to iCloud. Returns a count of what moved."""
    calendar = _calendar(source)
    pushed = 0

    pending = (
        supabase.table("events")
        .select("*")
        .eq("household_id", household_id)
        .eq("source_id", source["id"])
        .in_("sync_state", ["pending_create", "pending_update", "pending_delete"])
        .execute()
        .data
    )

    for event in pending:
        state = event["sync_state"]
        try:
            if state == "pending_create":
                uid = event.get("external_uid") or event["id"]
                calendar.add_event(_to_ical({**event, "external_uid": uid}))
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
                remote = _find_by_uid(calendar, event["external_uid"])
                if remote:
                    remote.data = _to_ical(event)
                    remote.save()
                supabase.table("events").update({
                    "sync_state": "synced", "last_error": None,
                }).eq("id", event["id"]).execute()

            elif state == "pending_delete":
                if event.get("external_uid"):
                    remote = _find_by_uid(calendar, event["external_uid"])
                    # None means it's already gone on Apple's side -- the
                    # outcome we wanted anyway.
                    if remote:
                        remote.delete()
                supabase.table("events").delete().eq("id", event["id"]).execute()

            pushed += 1

        except Exception as exc:
            supabase.table("events").update(
                {"last_error": str(exc)[:500]}
            ).eq("id", event["id"]).execute()
            print(f"[push error] {event['title']}: {exc}")

    return pushed


def pull_remote(supabase, household_id, source):
    """Bring iCloud's changes down."""
    calendar = _calendar(source)
    window_start = datetime.now(timezone.utc) - timedelta(days=WINDOW_PAST_DAYS)
    window_end = datetime.now(timezone.utc) + timedelta(days=WINDOW_FUTURE_DAYS)

    results = calendar.date_search(start=window_start, end=window_end, expand=True)
    pulled = 0
    # CalDAV's date_search just silently omits an event once it's deleted --
    # unlike Google's API, which hands back an explicit "cancelled" tombstone
    # in its sync feed -- so detecting a deletion means noticing its UID has
    # dropped out of this result set entirely, not reacting to any single
    # item in it.
    # One read of everything we already have for this source, instead of a
    # lookup per event.
    existing_by_uid = {
        r["external_uid"]: r
        for r in (
            supabase.table("events")
            .select("*")
            .eq("source_id", source["id"])
            .execute()
            .data
        )
        if r.get("external_uid")
    }

    # With expand=True a recurring event comes back as one VEVENT per
    # occurrence, all sharing a UID -- collapse to one row per UID (last one
    # wins, as it always has) so a series doesn't get written once per
    # occurrence and look "changed" on every run.
    remote_rows = {}
    for caldav_event in results:
        for vevent in caldav_event.icalendar_instance.walk("VEVENT"):
            row = _from_ical(vevent, source, household_id)
            if row:
                remote_rows[row["external_uid"]] = row
    seen_uids = set(remote_rows)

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
        else:
            supabase.table("events").insert({**row, "person_id": source.get("person_id")}).execute()
        pulled += 1

    # Anything already synced from this source that didn't show up above was
    # deleted on Apple's side -- remove our copy. sync_state == 'synced' is
    # the same "no unpushed local change" guard used above, just applied in
    # the other direction: a pending_* row is deliberately left alone (local
    # wins until it's pushed), so this can't clobber an in-flight local edit
    # or delete.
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
