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
After=network.target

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
sudo tee /etc/systemd/system/wall-calendar-kiosk.service > /dev/null <<EOF
[Unit]
Description=Wall calendar Chromium kiosk
After=wall-calendar-web.service graphical.target
Wants=wall-calendar-web.service

[Service]
Type=simple
User=${RUN_USER}
Environment=DISPLAY=:0
Environment=WAYLAND_DISPLAY=wayland-1
Environment=XDG_RUNTIME_DIR=/run/user/1000
ExecStartPre=/bin/sleep 8
ExecStart=${CHROMIUM_BIN} \\
  --kiosk \\
  --noerrdialogs \\
  --disable-infobars \\
  --disable-session-crashed-bubble \\
  --disable-features=TranslateUI \\
  --check-for-update-interval=31536000 \\
  --autoplay-policy=no-user-gesture-required \\
  --start-fullscreen \\
  http://localhost:4173
Restart=always
RestartSec=10

[Install]
WantedBy=graphical.target
EOF

# --- 6. Cron: calendar sync + screen power ------------------------------
echo "==> Scheduling the sync job"
CRON_SYNC="*/10 * * * * cd ${PROJECT_DIR}/sync && ./.venv/bin/python sync_calendars.py >> ${RUN_HOME}/wall-calendar-sync.log 2>&1"
CRON_UPDATE="30 4 * * * ${PROJECT_DIR}/scripts/update.sh >> ${RUN_HOME}/wall-calendar-update.log 2>&1"

( crontab -u "$RUN_USER" -l 2>/dev/null | grep -v 'sync_calendars.py' | grep -v 'wall-calendar/scripts/update.sh' ; \
  echo "$CRON_SYNC" ; echo "$CRON_UPDATE" ) | crontab -u "$RUN_USER" -

# --- 7. Disable screen blanking ----------------------------------------
echo "==> Disabling screen blanking"
mkdir -p "${RUN_HOME}/.config/autostart"
cat > "${RUN_HOME}/.config/autostart/disable-blanking.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Disable blanking
Exec=/bin/bash -c "xset s off; xset -dpms; xset s noblank; unclutter -idle 0.5 -root &"
X-GNOME-Autostart-enabled=true
EOF

# --- 8. Start it up -----------------------------------------------------
sudo systemctl daemon-reload
sudo systemctl enable wall-calendar-web.service wall-calendar-kiosk.service
sudo systemctl restart wall-calendar-web.service
sudo systemctl restart wall-calendar-kiosk.service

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
       tail -f ~/wall-calendar-sync.log

DONE
