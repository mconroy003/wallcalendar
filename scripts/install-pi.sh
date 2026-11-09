#!/usr/bin/env bash
# Wall calendar -- Raspberry Pi 5 installer.
#
# Usage (from the project root, on the Pi):
#   chmod +x scripts/install-pi.sh
#   ./scripts/install-pi.sh
#
# Safe to re-run: everything here is idempotent.

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_USER="${SUDO_USER:-$USER}"
RUN_HOME="$(getent passwd "$RUN_USER" | cut -d: -f6)"

echo "==> Installing wall calendar from ${PROJECT_DIR} for user ${RUN_USER}"

# --- 1. System packages -------------------------------------------------
echo "==> Installing system packages"
sudo apt-get update

# Package name varies by distro -- Debian Trixie (what the Pi 5 image ships)
# only has "chromium"; older Raspberry Pi OS releases used "chromium-browser".
# Whichever one apt has, the actual binary that ends up on $PATH is what
# matters for the systemd unit below, so we resolve that separately after
# install rather than guessing the path.
CHROMIUM_PKG="chromium"
if ! apt-cache show chromium >/dev/null 2>&1 && apt-cache show chromium-browser >/dev/null 2>&1; then
  CHROMIUM_PKG="chromium-browser"
fi

sudo apt-get install -y \
  "$CHROMIUM_PKG" \
  nodejs npm \
  python3-pip python3-venv \
  unclutter \
  wtype

CHROMIUM_BIN="$(command -v chromium || command -v chromium-browser || true)"
if [ -z "$CHROMIUM_BIN" ]; then
  echo "!! Installed ${CHROMIUM_PKG} but found neither a 'chromium' nor" >&2
  echo "!! 'chromium-browser' binary on PATH. Check the package install above." >&2
  exit 1
fi
echo "==> Using Chromium binary: ${CHROMIUM_BIN}"

# --- 2. Frontend build --------------------------------------------------
echo "==> Building the frontend"
cd "$PROJECT_DIR"

if [ ! -f .env.local ]; then
  echo "!! No .env.local found. Copying .env.example -- edit it and re-run."
  cp .env.example .env.local
  echo "!! Fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_HOUSEHOLD_ID"
  exit 1
fi

npm install
npm run build

# --- 3. Python sync environment ----------------------------------------
echo "==> Setting up the calendar sync job"
python3 -m venv "$PROJECT_DIR/sync/.venv"
"$PROJECT_DIR/sync/.venv/bin/pip" install --quiet --upgrade pip
"$PROJECT_DIR/sync/.venv/bin/pip" install --quiet -r "$PROJECT_DIR/sync/requirements.txt"

if [ ! -f "$PROJECT_DIR/sync/.env" ]; then
  cp "$PROJECT_DIR/sync/.env.example" "$PROJECT_DIR/sync/.env"
  echo "!! Created sync/.env -- fill in your Supabase service role key before syncing."
fi

# --- 4. Static file server ---------------------------------------------
echo "==> Installing the static server service"
sudo tee /etc/systemd/system/wall-calendar-web.service > /dev/null <<EOF
[Unit]
Description=Wall calendar static server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${RUN_USER}
WorkingDirectory=${PROJECT_DIR}
ExecStart=/usr/bin/npx --yes serve -s dist -l 4173
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

# --- 5. Kiosk browser ---------------------------------------------------
echo "==> Installing the kiosk service"
RUN_UID="$(id -u "$RUN_USER")"
sudo tee /etc/systemd/system/wall-calendar-kiosk.service > /dev/null <<EOF
[Unit]
Description=Wall calendar Chromium kiosk
After=wall-calendar-web.service graphical.target network-online.target
Wants=wall-calendar-web.service network-online.target

[Service]
Type=simple
User=${RUN_USER}
Environment=DISPLAY=:0
Environment=XDG_RUNTIME_DIR=/run/user/${RUN_UID}
Environment=CHROMIUM_BIN=${CHROMIUM_BIN}
ExecStartPre=/bin/sleep 8
ExecStart=${PROJECT_DIR}/scripts/kiosk-launch.sh
Restart=always
RestartSec=10

[Install]
WantedBy=graphical.target
EOF

# --- 6. Sync job (systemd timer) + nightly update (cron) ---------------
# The sync job runs every 30s, well under cron's 1-minute granularity, so
# it's a systemd service + timer instead. That also means a slow run just
# pushes the next one back rather than piling up overlapping cron jobs.
echo "==> Scheduling the sync job"
sudo tee /etc/systemd/system/wall-calendar-sync.service > /dev/null <<EOF
[Unit]
Description=Wall calendar sync (iCloud two-way + ICS + email)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=${RUN_USER}
WorkingDirectory=${PROJECT_DIR}/sync
ExecStart=${PROJECT_DIR}/sync/.venv/bin/python sync_calendars.py
# A hung network call would otherwise leave this oneshot "activating"
# forever, and the timer never starts another run while it is.
TimeoutStartSec=300
EOF

sudo tee /etc/systemd/system/wall-calendar-sync.timer > /dev/null <<'EOF'
[Unit]
Description=Run the wall calendar sync every 30 seconds

[Timer]
OnBootSec=30s
OnUnitActiveSec=30s
AccuracySec=1s

[Install]
WantedBy=timers.target
EOF

echo "==> Scheduling the nightly update"
CRON_UPDATE="30 4 * * * ${PROJECT_DIR}/scripts/update.sh >> ${RUN_HOME}/wall-calendar-update.log 2>&1"

( crontab -u "$RUN_USER" -l 2>/dev/null | grep -v 'sync_calendars.py' | grep -v 'wall-calendar/scripts/update.sh' ; \
  echo "$CRON_UPDATE" ) | crontab -u "$RUN_USER" -

# --- 7. labwc window rule: hide the kiosk window's titlebar ------------
# The kiosk runs via `chromium --app=` (see kiosk-launch.sh) rather than
# --kiosk/--start-fullscreen, because labwc doesn't render the on-screen
# keyboard's overlay over a true fullscreen surface. --app= mode leaves a
# small titlebar, which this rule suppresses. Window rules are matched by
# app_id, which Chromium synthesizes for --app= windows from the URL --
# confirmed via WAYLAND_DEBUG=1 rather than assumed.
#
# This edits the *system* config at /etc/xdg/labwc/, not
# ~/.config/labwc/: the Pi image runs `labwc -m` (--merge-config), which
# layers XDG base directories together rather than letting a user config
# override the system one -- a user-level autostart override still left
# the system wf-panel-pi entry running alongside it (as two copies of
# everything else in that file), and a user-level windowRule never took
# effect at all. Editing the system file directly sidesteps having to
# figure out labwc's exact merge precedence.
LABWC_SYS_RC="/etc/xdg/labwc/rc.xml"
if [ -f "$LABWC_SYS_RC" ] && ! grep -q 'chrome-localhost' "$LABWC_SYS_RC"; then
  echo "==> Adding labwc window rule to hide the kiosk titlebar"
  sudo cp "$LABWC_SYS_RC" "${LABWC_SYS_RC}.bak"
  if grep -q '<windowRules>' "$LABWC_SYS_RC"; then
    sudo sed -i 's#<windowRules>#<windowRules>\n    <windowRule identifier="chrome-localhost*" serverDecoration="no" />#' "$LABWC_SYS_RC"
  else
    sudo sed -i 's#</openbox_config>#  <windowRules>\n    <windowRule identifier="chrome-localhost*" serverDecoration="no" />\n  </windowRules>\n</openbox_config>#' "$LABWC_SYS_RC"
  fi
  echo "!! labwc window rules don'\''t hot-reload -- reboot the Pi to apply it."
else
  echo "!! No labwc config found at ${LABWC_SYS_RC} -- skipping titlebar rule (add it manually if you want the kiosk window's titlebar hidden)."
fi

# Without --kiosk/--start-fullscreen (see kiosk-launch.sh above), labwc's
# desktop taskbar (wf-panel-pi) is no longer suppressed either, so a plain
# reboot after this install would show it above the calendar. This is a
# single-purpose kiosk box, not a general desktop, so drop just that one
# line from the system autostart list rather than trying to override it.
LABWC_SYS_AUTOSTART="/etc/xdg/labwc/autostart"
if [ -f "$LABWC_SYS_AUTOSTART" ] && grep -q 'wf-panel-pi' "$LABWC_SYS_AUTOSTART"; then
  echo "==> Hiding the desktop taskbar for kiosk mode"
  sudo cp "$LABWC_SYS_AUTOSTART" "${LABWC_SYS_AUTOSTART}.bak"
  sudo sed -i '/wf-panel-pi/d' "$LABWC_SYS_AUTOSTART"
fi

# --- 8. Disable screen blanking ----------------------------------------
echo "==> Disabling screen blanking"
mkdir -p "${RUN_HOME}/.config/autostart"
cat > "${RUN_HOME}/.config/autostart/disable-blanking.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Disable blanking
Exec=/bin/bash -c "xset s off; xset -dpms; xset s noblank; unclutter -idle 0.5 -root &"
X-GNOME-Autostart-enabled=true
EOF

# --- 9. Start it up -----------------------------------------------------
sudo systemctl daemon-reload
sudo systemctl enable wall-calendar-web.service wall-calendar-kiosk.service wall-calendar-sync.timer
sudo systemctl restart wall-calendar-web.service
sudo systemctl restart wall-calendar-kiosk.service
sudo systemctl restart wall-calendar-sync.timer

chmod +x "$PROJECT_DIR/scripts/"*.sh

cat <<'DONE'

==> Done.

Next:
  1. Fill in sync/.env with your Supabase service role key, then test:
       cd sync && ./.venv/bin/python sync_calendars.py
  2. Check the kiosk:
       sudo systemctl status wall-calendar-kiosk
  3. Logs:
       journalctl -u wall-calendar-kiosk -f
       journalctl -u wall-calendar-sync -f

DONE
