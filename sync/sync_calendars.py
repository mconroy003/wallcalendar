"""
Wall Calendar sync job.

Run on a schedule (cron every 10-15 min) on the Pi. Two jobs in one script:

1. ICS sync — pulls every 'ics' calendar_sources row (Google/Apple/Outlook/Yahoo/
   Cozi/any public .ics link all work the same way here) and upserts events.
2. Email-to-calendar — polls a dedicated IMAP inbox for unread messages with a
   .ics attachment (this is what you'd point a "add to my calendar" email
   forward or share-invite at) and inserts those as events too.

Environment variables required (put these in a .env file, do not commit it):
  SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY   (service role, not anon -- this bypasses RLS
                               intentionally since it's a trusted server job)
  HOUSEHOLD_ID                (the household row this device belongs to)

  IMAP_HOST / IMAP_USER / IMAP_PASSWORD   (optional, for email-to-calendar)

Install:
  pip install -r requirements.txt

Apple/iCloud two-way sync is handled separately in icloud_sync.py and runs
first, so locally-made edits go up before anything comes back down. Set it
up with `python icloud_setup.py`.
"""

import os
import imaplib
import email
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv
from supabase import create_client
import icalendar
import recurring_ical_events

from icloud_sync import sync_icloud_sources, row_unchanged

load_dotenv()

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
HOUSEHOLD_ID = os.environ["HOUSEHOLD_ID"]

IMAP_HOST = os.environ.get("IMAP_HOST")
IMAP_USER = os.environ.get("IMAP_USER")
IMAP_PASSWORD = os.environ.get("IMAP_PASSWORD")

# How far back/forward to expand recurring events on each run.
WINDOW_PAST_DAYS = 30
WINDOW_FUTURE_DAYS = 365

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)


def upsert_event(source_id, person_id, external_uid, title, location, notes,
                  start_time, end_time, all_day):
    row = {
        "household_id": HOUSEHOLD_ID,
        "source_id": source_id,
        "person_id": person_id,
        "external_uid": external_uid,
        "title": title or "(untitled event)",
        "location": location,
        "notes": notes,
        "start_time": start_time.isoformat(),
        "end_time": end_time.isoformat() if end_time else None,
        "all_day": all_day,
    }
    # Skip identical rewrites -- see row_unchanged in icloud_sync.py.
    existing = (
        supabase.table("events")
        .select("*")
        .eq("source_id", source_id)
        .eq("external_uid", external_uid)
        .limit(1)
        .execute()
        .data
    )
    if existing and row_unchanged(existing[0], row):
        return
    supabase.table("events").upsert(row, on_conflict="source_id,external_uid").execute()


def sync_ics_source(source):
    import requests

    url = source["ics_url"]
    try:
        resp = requests.get(url, timeout=20)
        resp.raise_for_status()
    except Exception as exc:
        supabase.table("calendar_sources").update(
            {"sync_error": str(exc)[:500]}
        ).eq("id", source["id"]).execute()
        print(f"[error] {source['label']}: {exc}")
        return

    cal = icalendar.Calendar.from_ical(resp.content)
    window_start = datetime.now(timezone.utc) - timedelta(days=WINDOW_PAST_DAYS)
    window_end = datetime.now(timezone.utc) + timedelta(days=WINDOW_FUTURE_DAYS)

    occurrences = recurring_ical_events.of(cal).between(window_start, window_end)

    count = 0
    for comp in occurrences:
        uid = str(comp.get("UID", ""))
        title = str(comp.get("SUMMARY", ""))
        location = str(comp.get("LOCATION", "")) or None
        notes = str(comp.get("DESCRIPTION", "")) or None
        dtstart = comp["DTSTART"].dt
        dtend = comp["DTEND"].dt if comp.get("DTEND") else None
        all_day = not isinstance(dtstart, datetime)

        if all_day:
            dtstart = datetime.combine(dtstart, datetime.min.time(), tzinfo=timezone.utc)
            if dtend:
                dtend = datetime.combine(dtend, datetime.min.time(), tzinfo=timezone.utc)

        upsert_event(
            source_id=source["id"],
            person_id=source.get("person_id"),
            external_uid=uid,
            title=title,
            location=location,
            notes=notes,
            start_time=dtstart,
            end_time=dtend,
            all_day=all_day,
        )
        count += 1

    supabase.table("calendar_sources").update(
        {"last_synced_at": datetime.now(timezone.utc).isoformat(), "sync_error": None}
    ).eq("id", source["id"]).execute()
    print(f"[ok] {source['label']}: {count} events")


def sync_all_ics_sources():
    sources = (
        supabase.table("calendar_sources")
        .select("*")
        .eq("household_id", HOUSEHOLD_ID)
        .eq("kind", "ics")
        .execute()
        .data
    )
    for source in sources:
        sync_ics_source(source)


def sync_email_inbox():
    if not (IMAP_HOST and IMAP_USER and IMAP_PASSWORD):
        return

    # Ensure there's an 'email' source row to attribute these events to.
    existing = (
        supabase.table("calendar_sources")
        .select("*")
        .eq("household_id", HOUSEHOLD_ID)
        .eq("kind", "email")
        .execute()
        .data
    )
    if existing:
        email_source = existing[0]
    else:
        email_source = (
            supabase.table("calendar_sources")
            .insert({
                "household_id": HOUSEHOLD_ID,
                "label": "Emailed events",
                "kind": "email",
            })
            .execute()
            .data[0]
        )

    # Without a timeout a half-dead connection blocks forever, and since the
    # service is oneshot the 30s timer never fires another run.
    imap = imaplib.IMAP4_SSL(IMAP_HOST, timeout=30)
    imap.login(IMAP_USER, IMAP_PASSWORD)
    imap.select("INBOX")

    status, ids = imap.search(None, "UNSEEN")
    for msg_id in ids[0].split():
        status, data = imap.fetch(msg_id, "(RFC822)")
        msg = email.message_from_bytes(data[0][1])

        for part in msg.walk():
            if part.get_content_type() != "text/calendar" and not (
                part.get_filename() and part.get_filename().endswith(".ics")
            ):
                continue

            cal = icalendar.Calendar.from_ical(part.get_payload(decode=True))
            for comp in cal.walk("VEVENT"):
                dtstart = comp["DTSTART"].dt
                dtend = comp["DTEND"].dt if comp.get("DTEND") else None
                all_day = not isinstance(dtstart, datetime)
                if all_day:
                    dtstart = datetime.combine(dtstart, datetime.min.time(), tzinfo=timezone.utc)
                    if dtend:
                        dtend = datetime.combine(dtend, datetime.min.time(), tzinfo=timezone.utc)

                upsert_event(
                    source_id=email_source["id"],
                    person_id=None,
                    external_uid=str(comp.get("UID", msg_id.decode())),
                    title=str(comp.get("SUMMARY", "")),
                    location=str(comp.get("LOCATION", "")) or None,
                    notes=str(comp.get("DESCRIPTION", "")) or None,
                    start_time=dtstart,
                    end_time=dtend,
                    all_day=all_day,
                )
                print(f"[email] added: {comp.get('SUMMARY')}")

        imap.store(msg_id, "+FLAGS", "\\Seen")

    imap.logout()


if __name__ == "__main__":
    # Two-way source first: pushing local edits before pulling anything
    # means a fresh edit never loses to a stale remote copy.
    try:
        sync_icloud_sources(supabase, HOUSEHOLD_ID)
    except Exception as exc:
        print(f"[error] icloud sync: {exc}")

    sync_all_ics_sources()
    sync_email_inbox()
