# Wall calendar

A Skylight-style family calendar you run yourself, on your own Raspberry Pi 5
and touchscreen. Calendar sync, chores, lists, weather, sleep mode, parental
lock, multi-device sync, and a phone app -- without the $79/year.

## What's in the box

```
src/                    React frontend (also the phone PWA)
supabase/schema.sql     Database schema + row-level security
supabase/seed.sql       Bootstraps your household, people, lists, chores
supabase/functions/     Edge Function for sending share-access invites
sync/                   Python cron job: ICS feeds + email-to-calendar
scripts/install-pi.sh   One-shot Pi installer (kiosk, services, cron)
scripts/screen-power.sh Hard display on/off for scheduled sleep
scripts/update.sh       Nightly auto-update (git pull, rebuild, restart)
```

## Smoke test order

Work through these in order. Each step is verifiable on its own, so when
something breaks you know exactly which layer it's in.

### 1. Preview locally first (no Supabase needed)

```bash
npm install
npm run dev
```

With no `.env.local`, the app runs on built-in demo data. You should see the
month grid, the Day/Week/Month/Schedule tabs, the person color legend, the
weather strip, and the chores/lists/share/settings panels. **Verify the UI
here before touching the Pi.**

### 2. Stand up Supabase

1. Create a project at supabase.com.
2. SQL editor -> paste and run `supabase/schema.sql`.
3. Authentication -> Users -> Add user (this is your login).
4. Edit `supabase/seed.sql`: change `you@example.com` to that user's email,
   and edit the people/chores/location to match your household. Run it.
5. The notice output prints your household id. Copy it.

### 3. Connect the frontend

```bash
cp .env.example .env.local
```

Fill in `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Project Settings ->
API), and `VITE_HOUSEHOLD_ID` from step 2. Re-run `npm run dev`.

You'll now get a sign-in screen -- use the user you created in step 2. This is
required: row-level security scopes everything to household members, so an
unauthenticated session sees an empty calendar rather than an error. Sign in
once and the session persists across reloads and reboots, so the wall display
only ever asks for this on first setup. After signing in the "Demo data" badge
disappears and your seeded people and chores appear.

There's deliberately no sign-out button in the wall UI -- a kid tapping it
would take the display down until someone typed a password on a wall panel.
To sign a device out, clear the browser's site data.

### 4. Wire up two-way Google sync

This is what lets you add, edit, and delete everything from this app instead
of bouncing between it and your phone's calendar app.

```bash
cd sync
cp .env.example .env          # fill in SERVICE ROLE key + household id
python3 -m venv .venv
./.venv/bin/pip install -r requirements.txt
./.venv/bin/python google_auth.py
```

`google_auth.py` walks you through the Google Cloud Console setup in its
docstring (create a project, enable the Calendar API, add yourself as a test
user, download a Desktop-app OAuth client as `credentials.json`). It opens a
browser once, saves `token.json`, then prints your calendar ids.

Take the id of the calendar you want to write into and update the row the seed
created:

```sql
update calendar_sources
   set google_calendar_id = '<calendar-id>'
 where label = 'Family';
```

Then run a sync:

```bash
./.venv/bin/python sync_calendars.py
```

**How the two-way flow works.** The frontend never touches Google directly --
it only writes to Supabase, marking rows `pending_create` / `pending_update` /
`pending_delete`. The sync job on the Pi pushes those up, then pulls anything
new down. Push runs before pull on purpose: an edit you just made on the wall
would otherwise lose to a stale copy coming back from Google.

Practically that means an event you add here shows up in Google (and therefore
on every device already subscribed to that calendar) within one sync cycle,
every 30 seconds by default. Change `OnUnitActiveSec` in
`/etc/systemd/system/wall-calendar-sync.timer` if you want it slower (kinder
to the Google API quota, though at 30s you're nowhere near the default daily
limit for a single household).

**Read-only calendars.** Any source with `writable = false` -- a work Outlook
feed, a school calendar, your spouse's shared iCloud -- still flows in, but the
editor shows those events greyed out with a note to edit them in their own
calendar. That's deliberate: writing into someone else's calendar from a
kitchen wall panel is how you start arguments.

#### Additional read-only calendars via ICS

Get an ICS URL from any other calendar you want to pull in:

- **Google Calendar**: Settings -> your calendar -> "Secret address in iCal format"
- **Apple / iCloud**: Calendar app -> Share Calendar -> Public Calendar
- **Outlook**: Calendar -> Share -> Publish -> ICS link
- **Yahoo / Cozi / anything else**: look for "export" or "subscribe" -- they
  all publish standard ICS, which is why one parser covers all of them

Add it as a source:

```sql
insert into calendar_sources (household_id, person_id, label, kind, ics_url)
values ('<household-id>', '<person-id>', 'Mason work', 'ics', 'https://...ics');
```

Re-run `./.venv/bin/python sync_calendars.py` and you should see
`[ok] Mason work: N events`. Refresh the frontend -- real events appear.
Sync runs every 30 seconds once installed on the Pi (`wall-calendar-sync.timer`).

**Email-to-calendar** is optional: set `IMAP_*` in `sync/.env` to a dedicated
inbox (use an app password, not your real one). Forward any invite there and
it lands on the calendar on the next sync.

### 5. Deploy to the Pi

Clone your repo directly onto the Pi:

```bash
git clone https://github.com/mconroy003/wallcalendar.git wall-calendar
cd wall-calendar
```

This is what makes `scripts/update.sh` work later -- it does `git pull`, so
the Pi can pull your future pushes without you touching it again. Then:

```bash
cd wall-calendar
chmod +x scripts/*.sh
./scripts/install-pi.sh
```

That installs Chromium, builds the frontend, creates the Python venv, sets up
three systemd services (static server on :4173, kiosk browser, and a sync
timer that runs every 30s), schedules the nightly update cron job, and
disables screen blanking.

Check it:

```bash
sudo systemctl status wall-calendar-kiosk
journalctl -u wall-calendar-kiosk -f
journalctl -u wall-calendar-sync -f
```

### 6. Screen config for the ROADOM 10.1"

The panel is 1024x600, which isn't a standard mode, so set it explicitly in
`/boot/firmware/config.txt`:

```
hdmi_force_hotplug=1
hdmi_group=2
hdmi_mode=87
hdmi_cvt=1024 600 60 6 0 0 0
```

Reboot. Remember the screen needs its own microUSB power -- the Pi 5's USB-C
supply doesn't power it, so plan for two cables at the wall.

### 7. Phone app

Open `http://<pi-ip>:4173` on your phone and use "Add to Home Screen." It
installs as a PWA with its own icon, full screen, no browser chrome, and the
layout switches to a phone-friendly version automatically. Sign in with the
same account. Same data, live synced.

For access outside the house, put it behind the Cloudflare Tunnel you're
already running -- same pattern as the Torn tracker.

**This is the only app you need to open.** With two-way Google sync on, adding
or editing an event here writes back to Google, so it lands on every device
that already subscribes to that calendar. Your phone's calendar app keeps
working -- you just don't have to use it. Chores, lists, and settings live only
here, which is what makes the PWA worth installing.

A PWA isn't a store app: no push notifications on iOS unless it's installed to
the home screen, and no App Store presence. If you later want real reminders,
that's the point where an Expo build earns its keep -- and it would reuse this
same Supabase backend, so none of this work gets thrown away.

### 8. Share access (optional)

Inviting people needs the Edge Function, since invites require the service
role key:

```bash
supabase functions deploy invite-member
```

Then use the share panel (the up-arrow icon in the header).

## Feature status

| Feature | Status |
|---|---|
| Google Calendar two-way sync (add/edit/delete from here) | Done |
| Read-only sync (Apple/Outlook/Yahoo/Cozi/any ICS) | Done |
| Full event editing (create, edit, delete) | Done |
| Email events to your calendar | Done (IMAP polling) |
| Day / Week / Month / Schedule views | Done |
| Color coding per person | Done |
| Chore chart with daily completion | Done |
| Custom lists (grocery included) | Done |
| Weather | Done (Open-Meteo, no API key) |
| Sleep mode | Done (in-app dimming + optional hard HDMI off) |
| Parental lock | Done (hashed PIN, persisted, syncs across devices) |
| Device linking | Done (any Pi on the same household id, live via Realtime) |
| Share access | Done (needs the Edge Function deployed) |
| Mobile app | Done (PWA) |
| Automatic updates | Done (nightly cron, skips if you have local changes) |
| Sign-in / session persistence | Done (once per device, survives reboots) |

## Known rough edges

- The parental PIN uses a plain SHA-256 hash. That's deterrence for kids, not
  real security -- a 4-digit space brute-forces instantly for anyone with
  database access. Fine for its actual job.
- Recurring events are expanded by the sync job into a fixed window (30 days
  back, 365 forward). Events beyond that window won't appear until a later
  sync run catches up.
- Changes you make here take up to one sync cycle (default 30s) to reach
  Google. The wall display and your phone PWA update instantly via Realtime;
  it's only the Google round-trip that lags.
- Conflict handling is last-writer-wins, with the local push running first.
  If you edit the same event on the wall and on your phone's Google Calendar
  within the same sync cycle, the wall's version wins. Fine for a family
  calendar, not something to build a shared work calendar on.
- Recurring events are expanded into individual occurrences, so editing one
  edits just that occurrence, not the series. Edit the series in Google.
- The share panel lists members by user id rather than email, since emails
  live in `auth.users` which the frontend can't read directly.
