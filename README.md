# Wall calendar

A Skylight-style family calendar you run yourself, on your own Raspberry Pi 5
and touchscreen. Calendar sync, chores, lists, weather, sleep mode, parental
lock, multi-device sync, and a phone app -- without the $79/year.

## What's in the box

```
src/                    React frontend (also the phone PWA)
supabase/schema.sql     Database schema + row-level security
supabase/seed.sql       Bootstraps your household, people, lists, chores
supabase/functions/     Edge Functions: share invites, recipe import, voice-add groceries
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

### 4. Wire up two-way Apple/iCloud sync

This is what lets you add, edit, and delete everything from this app instead
of bouncing between it and Apple Calendar -- and lets anyone in the household
who'd rather stay in Apple Calendar just keep doing that, since edits flow
both directions. It's over CalDAV, which is simpler to set up than Google's
OAuth: just an app-specific password, no OAuth app or browser flow.

```bash
cd sync
cp .env.example .env          # fill in SERVICE ROLE key + household id
python3 -m venv .venv
./.venv/bin/pip install -r requirements.txt
```

1. Turn on two-factor authentication for the Apple ID that will own the
   shared calendar, if it isn't already (required for the next step).
2. https://appleid.apple.com -> Sign-In and Security -> App-Specific
   Passwords -> generate one (e.g. "Wall Calendar Sync").
3. In the Calendar app, create or pick a calendar to be the shared one, then
   share it with the other household member's Apple ID with **edit**
   permission -- that's what makes it two-way for both people instead of
   read-only for one.
4. Add to `sync/.env`:
   ```
   ICLOUD_USERNAME=your-apple-id@icloud.com
   ICLOUD_APP_PASSWORD=your-app-specific-password
   ```
5. `./.venv/bin/python icloud_setup.py` lists every calendar visible to that
   account with its CalDAV URL. Find the shared one and add it as a source:
   ```sql
   insert into calendar_sources (household_id, label, kind, caldav_url, writable)
   values ('<household-id>', 'Family', 'icloud', '<url-from-above>', true);
   ```

Then run a sync:

```bash
./.venv/bin/python sync_calendars.py
```

**How the two-way flow works.** The frontend never touches iCloud directly --
it only writes to Supabase, marking rows `pending_create` / `pending_update` /
`pending_delete`. The sync job on the Pi pushes those up, then pulls anything
new down (including deletions -- CalDAV silently omits a deleted event rather
than flagging it, so the sync notices by diffing against what it previously
saw). Push runs before pull on purpose: an edit you just made on the wall
would otherwise lose to a stale copy coming back from iCloud.

Practically that means an event you add here shows up in Apple Calendar (and
therefore on every device sharing that calendar) within one sync cycle, every
30 seconds by default. Change `OnUnitActiveSec` in
`/etc/systemd/system/wall-calendar-sync.timer` if you want it slower.

`person_id` (who an event belongs to) is only ever set when an event is first
pulled in from iCloud, never overwritten on later syncs -- CalDAV has no
concept of "which household member," so reassigning who an event belongs to
in the app sticks instead of getting stomped back on the next sync.

**Why iCloud?** The first version synced both ways with Google Calendar through
its API, using sync tokens to fetch only what had changed. I replaced it with
iCloud over CalDAV, which needs only an app-specific password instead of
Google's OAuth setup. The [original Google sync code](https://github.com/mconroy003/wallcalendar/blob/a1e94ec3cab5d73d46a9449a3e3af46bbe7553ed/sync/google_sync.py)
is still in the history.

**Read-only calendars.** Any source with `writable = false` -- a work Outlook
feed, a school calendar -- still flows in, but the editor shows those events
greyed out with a note to edit them in their own calendar. That's deliberate:
writing into someone else's calendar from a kitchen wall panel is how you
start arguments.

#### Additional read-only calendars via ICS

Get an ICS URL from any other calendar you want to pull in:

- **Google Calendar**: Settings -> your calendar -> "Secret address in iCal format"
- **Apple / iCloud**: Calendar app -> Share Calendar -> Public Calendar (read-only
  -- see the two-way setup above if you want edits to flow both directions)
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

**This is the only app you need to open.** With two-way iCloud sync on, adding
or editing an event here writes back to Apple Calendar, so it lands on every
device sharing that calendar. Whoever prefers Apple Calendar can keep using
it -- you just don't have to. Chores, lists, and settings live only here,
which is what makes the PWA worth installing.

The PWA is the easy path and needs nothing below this point. There's also a
real native iOS app wrapping the same frontend -- see the next section.

### 9. Native iOS app (App Store Connect / TestFlight)

The `ios/` directory is a Capacitor-wrapped build of this same frontend --
same Supabase backend, no separate codebase to maintain. It's built and signed
in the cloud via Ionic Appflow (no Mac owned locally), and distributed through
TestFlight rather than the public App Store.

```bash
npm run cap:sync   # rebuild the web app + copy it into ios/App/App/public
npm run cap:open   # open the Xcode project (only works if you're on a Mac)
```

There are two version numbers, and they follow different rules:

| Setting | Xcode key | What it is | When to bump |
|---|---|---|---|
| Build number | `CURRENT_PROJECT_VERSION` | Internal, not user-visible | **Every single upload, no exceptions** |
| Version | `MARKETING_VERSION` | What shows in TestFlight/the App Store (`1.0`, `1.1`, `2.0`...) | Only for an actual release milestone -- can stay the same across several builds |

**Before every TestFlight upload, bump `CURRENT_PROJECT_VERSION`.** Apple
rejects any upload whose build number isn't strictly higher than the last one
already on file for this app -- true even when `MARKETING_VERSION` doesn't
change. Skip this and Appflow's upload step fails with:

```
The provided entity includes an attribute with a value that has already been
used (-19232) The bundle version must be higher than the previously uploaded
version
```

**Keep the build number climbing even across a version bump -- never reset
it back down.** Apple's own docs suggest build numbers reset per-version are
fine (`1.0` build 12, then `1.1` build 1), but enforcement of that has been
inconsistent in practice, and the failure mode is the same upload error above.
Simplest rule that never breaks: `CURRENT_PROJECT_VERSION` only ever goes up,
period, regardless of what `MARKETING_VERSION` is doing.

So the actual workflow:
- Small fix, same release -> bump `CURRENT_PROJECT_VERSION` only
- Meaningful update worth calling out in TestFlight's "what to test" -> bump
  both `MARKETING_VERSION` (e.g. `1.0` -> `1.1`) and `CURRENT_PROJECT_VERSION`

Bump build number in `ios/App/App.xcodeproj/project.pbxproj` (both the Debug
and Release `CURRENT_PROJECT_VERSION` entries):

```bash
sed -i 's/CURRENT_PROJECT_VERSION = N;/CURRENT_PROJECT_VERSION = N+1;/g' \
  ios/App/App.xcodeproj/project.pbxproj
```

Bump marketing version the same way, both `MARKETING_VERSION` entries:

```bash
sed -i 's/MARKETING_VERSION = 1.0;/MARKETING_VERSION = 1.1;/g' \
  ios/App/App.xcodeproj/project.pbxproj
```

Either way: `npm run cap:sync`, commit, and push -- Appflow builds from the
pushed `main` branch, not from anything local, so nothing you do here matters
to Appflow until it's actually pushed.

Other one-time setup already done and living in the repo:
- `capacitor.config.json` -- app id `com.wallcalendar.app`, display name
  "Family Wall Calendar" (kept in sync with `ios/App/App/Info.plist`'s
  `CFBundleDisplayName`, the PWA manifest, and `index.html`'s `<title>`)
- `ios/App/App/Info.plist` -- `ITSAppUsesNonExemptEncryption` set to `false`
  (the app only uses standard HTTPS/TLS to talk to Supabase, which is exempt
  from export compliance review, so this answers that question on every
  upload instead of prompting each time)
- Signing certificate + provisioning profile live in Appflow's dashboard, not
  in this repo -- the private key that generated the certificate never leaves
  the Pi (`~/ios-signing/`, outside the repo, gitignored by nothing because
  it's not inside the project directory at all)

**Ionic Appflow is being sunset** (Ionic's own announcement: all Appflow
services end December 31, 2027, no longer sold to new customers). Fine for
now -- this is an occasional personal build, not a CI pipeline under load --
but if Appflow support degrades before then, Capawesome Cloud and Capgo both
market themselves as drop-in replacements built for exactly this migration.

### 8. Share access (optional)

Inviting people needs the Edge Function, since invites require the service
role key:

```bash
supabase functions deploy invite-member
```

Then use the share panel (the up-arrow icon in the header).

### 10. Add grocery items by voice (Siri / HomePod, optional)

`add-grocery-item` is a small Edge Function built for a Siri Shortcut
rather than the app itself -- there's no signed-in session to check when
Siri calls it, so a shared secret stands in for a login instead:

```bash
supabase functions deploy add-grocery-item --no-verify-jwt
supabase secrets set SHORTCUTS_SECRET=<a long random string>
```

`--no-verify-jwt` is required here (unlike the other two functions above) --
the caller has no Supabase auth token at all. It expects a POST body of
`{"text": "milk", "secret": "..."}` and guesses a category the same way
the app itself does when you type an item in.

To wire it up: on iPhone, Shortcuts app -> New Shortcut -> add "Get
Contents of URL", set it to POST to the function's URL
(`https://<project-ref>.supabase.co/functions/v1/add-grocery-item`) with a
JSON body containing your secret and a "Dictate Text" (or Siri's
built-in phrase-parameter) result as `text`. Name the shortcut something
you can say naturally, then set its Siri phrase in the shortcut's details.
Personal Shortcuts with a Siri phrase sync to every HomePod signed into
the same iCloud account automatically -- nothing extra to configure on
the HomePod itself. `guessGroceryCategory` is duplicated in
`supabase/functions/add-grocery-item/groceryCategories.ts` since Edge
Functions deploy as an isolated bundle and can't import from `src/`; keep
the two in sync by hand if the categorization rules change.

## Feature status

| Feature | Status |
|---|---|
| Apple/iCloud Calendar two-way sync (add/edit/delete from here) | Done |
| Read-only sync (Google/Outlook/Yahoo/Cozi/any ICS) | Done |
| Full event editing (create, edit, delete) | Done |
| Email events to your calendar | Done (IMAP polling) |
| Day / Week / Month / Schedule views | Done |
| Color coding per person | Done |
| Chore chart with daily completion | Done |
| Custom lists (grocery included) | Done |
| Add grocery items by voice (Siri Shortcut / HomePod) | Done (needs the Edge Function deployed + a Shortcut set up) |
| Weather | Done (Open-Meteo, no API key) |
| Sleep mode | Done (in-app dimming + optional hard HDMI off) |
| Parental lock | Done (hashed PIN, persisted, syncs across devices) |
| Device linking | Done (any Pi on the same household id, live via Realtime) |
| Share access | Done (needs the Edge Function deployed) |
| Mobile app | Done (PWA) |
| Native iOS app | Done (Capacitor, TestFlight via Ionic Appflow) |
| Automatic updates | Done (nightly cron, skips if you have local changes) |
| Sign-in / session persistence | Done (once per device, survives reboots) |

## Known rough edges

- The parental PIN uses a plain SHA-256 hash. That's deterrence for kids, not
  real security -- a 4-digit space brute-forces instantly for anyone with
  database access. Fine for its actual job.
- The iCloud sync only looks at a fixed window (30 days back, 365 forward).
  Events beyond that window won't appear until a later sync run catches up.
- Changes you make here take up to one sync cycle (default 30s) to reach
  iCloud. The wall display and your phone PWA update instantly via Realtime;
  it's only the iCloud round-trip that lags.
- Conflict handling is last-writer-wins, with the local push running first.
  If you edit the same event on the wall and in Apple Calendar within the
  same sync cycle, the wall's version wins. Fine for a family calendar, not
  something to build a shared work calendar on.
- Repeating events sync both ways as real series (one, this & following, or
  all), but only for rules the wall's Repeat picker can express: every N
  days/weeks (on chosen weekdays)/months/years, optionally until a date or
  for N times. A series made in Apple Calendar with anything fancier (e.g.
  "second Tuesday of the month") shows on the wall as individual
  occurrences instead: editing or deleting one changes just that date on
  Apple's side, and the series as a whole has to be edited in Apple Calendar.
- The share panel lists members by user id rather than email, since emails
  live in `auth.users` which the frontend can't read directly.
- The iOS build number does not auto-increment. Forgetting to bump
  `CURRENT_PROJECT_VERSION` before pushing is the single most common reason a
  TestFlight upload fails -- see "Native iOS app" above.
