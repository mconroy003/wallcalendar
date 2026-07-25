"""
One-time Google Calendar authorization.

Run this once to produce `token.json`, which the sync job then uses forever
(it holds a refresh token, so you won't be asked again unless you revoke it).

Setup, first time only:

  1. Go to https://console.cloud.google.com/ and create a project.
  2. APIs & Services -> Library -> enable "Google Calendar API".
  3. APIs & Services -> OAuth consent screen:
       - User type: External
       - Fill in the app name and your email
       - Add yourself under "Test users" (this matters -- without it you'll
         get "access blocked" when you try to authorize)
       - You do NOT need to submit for verification; a personal project in
         testing mode works fine and the refresh token stays valid as long
         as you're a listed test user.
  4. APIs & Services -> Credentials -> Create credentials -> OAuth client ID:
       - Application type: Desktop app
       - Download the JSON, save it next to this file as `credentials.json`
  5. Run:  python google_auth.py

If the Pi is headless or you'd rather not do this on the wall display, run
this on your laptop and copy the resulting token.json to the Pi -- it's just
a file.
"""

import os
import sys

from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials

# Read/write access. The narrower calendar.events scope also works if you'd
# rather not grant calendar-list access, but then you must supply calendar IDs
# by hand instead of using list_calendars() below.
SCOPES = ["https://www.googleapis.com/auth/calendar"]

HERE = os.path.dirname(os.path.abspath(__file__))
CREDENTIALS_FILE = os.path.join(HERE, "credentials.json")
TOKEN_FILE = os.path.join(HERE, "token.json")


def load_credentials():
    """Return valid credentials, refreshing or re-authorizing as needed."""
    creds = None
    if os.path.exists(TOKEN_FILE):
        creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)

    if creds and creds.valid:
        return creds

    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
        with open(TOKEN_FILE, "w") as fh:
            fh.write(creds.to_json())
        return creds

    if not os.path.exists(CREDENTIALS_FILE):
        sys.exit(
            f"Missing {CREDENTIALS_FILE}.\n"
            "Download your OAuth client JSON from Google Cloud Console "
            "(Credentials -> OAuth client ID -> Desktop app) and save it there."
        )

    flow = InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE, SCOPES)
    # Opens a browser and captures the redirect on localhost. If you're on a
    # headless box, run this step on a machine with a browser instead.
    creds = flow.run_local_server(port=0)

    with open(TOKEN_FILE, "w") as fh:
        fh.write(creds.to_json())

    return creds


def list_calendars(creds):
    from googleapiclient.discovery import build

    service = build("calendar", "v3", credentials=creds)
    entries = service.calendarList().list().execute().get("items", [])
    return entries


if __name__ == "__main__":
    creds = load_credentials()
    print(f"Authorized. Token saved to {TOKEN_FILE}\n")

    print("Your calendars (use the id when creating a calendar_sources row):\n")
    for entry in list_calendars(creds):
        access = entry.get("accessRole", "")
        writable = access in ("owner", "writer")
        print(f"  {entry['summary']}")
        print(f"    id:       {entry['id']}")
        print(f"    access:   {access}{'  (writable)' if writable else '  (read only)'}")
        print()

    print("Next: insert a calendar_sources row, e.g.\n")
    print("  insert into calendar_sources")
    print("    (household_id, label, kind, google_calendar_id, writable)")
    print("  values")
    print("    ('<household-id>', 'Family', 'google', '<calendar-id>', true);")
