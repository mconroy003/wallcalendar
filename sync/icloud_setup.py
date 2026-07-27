"""
One-time Apple/iCloud Calendar discovery.

Unlike Google, there's no browser-based authorization flow here: iCloud's
CalDAV server just wants an Apple ID and an app-specific password over HTTP
Basic Auth. Setup, first time only:

  1. Turn on two-factor authentication for the Apple ID that will own the
     shared calendar, if it isn't already (required for app-specific
     passwords).
  2. Go to https://appleid.apple.com -> Sign-In and Security ->
     App-Specific Passwords -> generate one, label it something like
     "Wall Calendar Sync".
  3. On iPhone/iPad/Mac, in the Calendar app, create (or pick an existing)
     calendar to be the shared "Family" calendar, then share it with the
     other household member's Apple ID with edit permission -- this is what
     makes it two-way for both of you instead of read-only for one.
  4. Put the Apple ID and the app-specific password in sync/.env as
     ICLOUD_USERNAME / ICLOUD_APP_PASSWORD (see .env.example).
  5. Run:  python icloud_setup.py
     This lists every calendar visible to that account -- pick the shared
     one and use its URL when inserting a calendar_sources row.
"""

import os
import sys

from dotenv import load_dotenv
import caldav

load_dotenv()

ICLOUD_URL = "https://caldav.icloud.com"


def list_calendars():
    username = os.environ.get("ICLOUD_USERNAME")
    password = os.environ.get("ICLOUD_APP_PASSWORD")
    if not username or not password:
        sys.exit(
            "Missing ICLOUD_USERNAME / ICLOUD_APP_PASSWORD in sync/.env -- "
            "see the setup steps at the top of this file."
        )

    client = caldav.DAVClient(url=ICLOUD_URL, username=username, password=password)
    principal = client.principal()
    return principal.get_calendars()


if __name__ == "__main__":
    calendars = list_calendars()
    print(f"Found {len(calendars)} calendar(s):\n")
    for cal in calendars:
        print(f"  {cal.get_display_name() or cal.name}")
        print(f"    url: {cal.url}")
        print()

    print("Next: insert a calendar_sources row for the shared one, e.g.\n")
    print("  insert into calendar_sources")
    print("    (household_id, label, kind, caldav_url, writable)")
    print("  values")
    print("    ('<household-id>', 'Family', 'icloud', '<url-from-above>', true);")
