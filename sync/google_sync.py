"""
Two-way Google Calendar sync.

Ordering matters and is deliberate: push first, then pull. If we pulled first,
a locally-edited event would get overwritten by the stale Google copy before
our change ever left the building.

Push:
  pending_create  -> events.insert, store the returned id, mark synced
  pending_update  -> events.update
  pending_delete  -> events.delete, then remove the local row
Pull:
  incremental via syncToken when we have one, full window otherwise.
  Rows still in a pending_* state are skipped -- local wins until it's pushed.

Conflict policy is last-writer-wins, and in practice the pusher wins because
push runs first. For a family calendar that's the right trade: simple, and
the failure mode is "the edit you just made on the wall sticks".
"""

import os
from datetime import datetime, timedelta, timezone

from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from google_auth import load_credentials

WINDOW_PAST_DAYS = 30
WINDOW_FUTURE_DAYS = 365

HERE = os.path.dirname(os.path.abspath(__file__))


def _service():
    return build("calendar", "v3", credentials=load_credentials(), cache_discovery=False)


def _to_google(event):
    """Our row -> Google's event body."""
    body = {
        "summary": event["title"],
        "location": event.get("location"),
        "description": event.get("notes"),
    }
    if event.get("all_day"):
        start = datetime.fromisoformat(event["start_time"].replace("Z", "+00:00"))
        end_raw = event.get("end_time")
        end = datetime.fromisoformat(end_raw.replace("Z", "+00:00")) if end_raw else start + timedelta(days=1)
        # Google treats all-day end dates as exclusive.
        if end.date() <= start.date():
            end = start + timedelta(days=1)
        body["start"] = {"date": start.date().isoformat()}
        body["end"] = {"date": end.date().isoformat()}
    else:
        body["start"] = {"dateTime": event["start_time"]}
        body["end"] = {"dateTime": event.get("end_time") or event["start_time"]}
    return body


def _from_google(item, source, household_id):
    """Google's event -> our row. Returns None for events we should skip."""
    if item.get("status") == "cancelled":
        return None

    start = item.get("start", {})
    end = item.get("end", {})
    all_day = "date" in start

    if all_day:
        start_time = datetime.fromisoformat(start["date"]).replace(tzinfo=timezone.utc)
        end_time = datetime.fromisoformat(end["date"]).replace(tzinfo=timezone.utc) if end.get("date") else None
    else:
        if not start.get("dateTime"):
            return None
        start_time = datetime.fromisoformat(start["dateTime"])
        end_time = datetime.fromisoformat(end["dateTime"]) if end.get("dateTime") else None

    return {
        "household_id": household_id,
        "source_id": source["id"],
        "person_id": source.get("person_id"),
        "google_event_id": item["id"],
        "external_uid": item.get("iCalUID") or item["id"],
        "title": item.get("summary") or "(untitled event)",
        "location": item.get("location"),
        "notes": item.get("description"),
        "start_time": start_time.isoformat(),
        "end_time": end_time.isoformat() if end_time else None,
        "all_day": all_day,
        "sync_state": "synced",
    }


def push_pending(supabase, household_id, source):
    """Send locally-made changes up to Google. Returns a count of what moved."""
    service = _service()
    cal_id = source["google_calendar_id"]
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
                created = service.events().insert(
                    calendarId=cal_id, body=_to_google(event)
                ).execute()
                supabase.table("events").update({
                    "google_event_id": created["id"],
                    "external_uid": created.get("iCalUID") or created["id"],
                    "sync_state": "synced",
                    "last_error": None,
                }).eq("id", event["id"]).execute()

            elif state == "pending_update":
                if not event.get("google_event_id"):
                    # Edited before its create ever landed -- treat as a create.
                    supabase.table("events").update(
                        {"sync_state": "pending_create"}
                    ).eq("id", event["id"]).execute()
                    continue
                service.events().update(
                    calendarId=cal_id,
                    eventId=event["google_event_id"],
                    body=_to_google(event),
                ).execute()
                supabase.table("events").update({
                    "sync_state": "synced", "last_error": None,
                }).eq("id", event["id"]).execute()

            elif state == "pending_delete":
                if event.get("google_event_id"):
                    try:
                        service.events().delete(
                            calendarId=cal_id, eventId=event["google_event_id"]
                        ).execute()
                    except HttpError as exc:
                        # 404/410 means it's already gone on Google's side,
                        # which is the outcome we wanted anyway.
                        if exc.resp.status not in (404, 410):
                            raise
                supabase.table("events").delete().eq("id", event["id"]).execute()

            pushed += 1

        except HttpError as exc:
            supabase.table("events").update(
                {"last_error": f"{exc.resp.status}: {exc}"[:500]}
            ).eq("id", event["id"]).execute()
            print(f"[push error] {event['title']}: {exc}")

    return pushed


def pull_remote(supabase, household_id, source):
    """Bring Google's changes down. Uses syncToken for incremental pulls."""
    service = _service()
    cal_id = source["google_calendar_id"]
    sync_token = source.get("google_sync_token")
    pulled = 0

    params = {"calendarId": cal_id, "singleEvents": True, "maxResults": 250}
    if sync_token:
        params["syncToken"] = sync_token
    else:
        params["timeMin"] = (datetime.now(timezone.utc) - timedelta(days=WINDOW_PAST_DAYS)).isoformat()
        params["timeMax"] = (datetime.now(timezone.utc) + timedelta(days=WINDOW_FUTURE_DAYS)).isoformat()
        params["orderBy"] = "startTime"

    page_token = None
    next_sync_token = None

    while True:
        if page_token:
            params["pageToken"] = page_token
        try:
            resp = service.events().list(**params).execute()
        except HttpError as exc:
            if exc.resp.status == 410:
                # syncToken expired -- Google wants a full resync.
                supabase.table("calendar_sources").update(
                    {"google_sync_token": None}
                ).eq("id", source["id"]).execute()
                print(f"[pull] {source['label']}: sync token expired, will do a full pull next run")
                return 0
            raise

        for item in resp.get("items", []):
            if item.get("status") == "cancelled":
                # Deleted on Google -- remove our copy unless we have unpushed
                # local changes for it.
                supabase.table("events").delete() \
                    .eq("source_id", source["id"]) \
                    .eq("google_event_id", item["id"]) \
                    .eq("sync_state", "synced") \
                    .execute()
                continue

            row = _from_google(item, source, household_id)
            if not row:
                continue

            # Don't clobber a local edit that hasn't been pushed yet.
            existing = (
                supabase.table("events")
                .select("id, sync_state")
                .eq("source_id", source["id"])
                .eq("google_event_id", item["id"])
                .maybe_single()
                .execute()
                .data
            )
            if existing and existing["sync_state"] != "synced":
                continue

            supabase.table("events").upsert(
                row, on_conflict="source_id,google_event_id"
            ).execute()
            pulled += 1

        page_token = resp.get("nextPageToken")
        next_sync_token = resp.get("nextSyncToken", next_sync_token)
        if not page_token:
            break

    update = {"last_synced_at": datetime.now(timezone.utc).isoformat(), "sync_error": None}
    if next_sync_token:
        update["google_sync_token"] = next_sync_token
    supabase.table("calendar_sources").update(update).eq("id", source["id"]).execute()

    return pulled


def sync_google_sources(supabase, household_id):
    sources = (
        supabase.table("calendar_sources")
        .select("*")
        .eq("household_id", household_id)
        .eq("kind", "google")
        .execute()
        .data
    )

    for source in sources:
        if not source.get("google_calendar_id"):
            print(f"[skip] {source['label']}: no google_calendar_id set")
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
