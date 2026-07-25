#!/usr/bin/env bash
# Launches the kiosk Chromium as a native Wayland client.
#
# Why this exists instead of a plain ExecStart= line: the kiosk runs as a
# systemd *system* service (not a user session service), so it doesn't
# inherit the graphical session's environment -- WAYLAND_DISPLAY has to be
# figured out and exported here. It's deliberately not hardcoded to
# wayland-0: that's what labwc happens to allocate today, but the socket
# name isn't guaranteed and a stale guess is exactly how this broke before
# (the old unit hardcoded wayland-1, which never existed on this install,
# silently pushing Chromium onto XWayland instead).
#
# Running as native Wayland (rather than the XWayland fallback Chromium
# picks when it can't find the socket) matters for one specific thing: it's
# what lets squeekboard (or any Wayland on-screen keyboard) auto-show when a
# text field is focused. Under XWayland it never did.
#
# Also deliberately NOT using --kiosk/--start-fullscreen: labwc doesn't
# render the on-screen keyboard's overlay layer over a true fullscreen
# surface (confirmed by testing both ways -- the keyboard's Wayland
# input-method state flips to "visible" either way, it just never draws
# when the browser is fullscreen). --app= mode gives the same chrome-less,
# single-purpose window without setting the fullscreen state, so the
# keyboard actually appears. The small titlebar --app= leaves behind is
# suppressed via a labwc windowRule in ~/.config/labwc/rc.xml instead
# (matched on the app_id Chromium synthesizes for --app= windows).
#
# CHROMIUM_BIN is expected to be set in the environment (by the systemd
# unit); falls back to searching PATH if it isn't.

set -euo pipefail

CHROMIUM_BIN="${CHROMIUM_BIN:-$(command -v chromium || command -v chromium-browser)}"
RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

# Running as a systemd *system* service means no session D-Bus is inherited
# (unlike an interactively-launched process, which gets one from its login
# session) -- without it, Chromium's Wayland text-input/IME bootstrapping
# never engages, so the on-screen keyboard never gets asked to show up even
# though the underlying Wayland protocol itself doesn't need D-Bus. The user
# session bus is conventionally this well-known socket path.
if [ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ] && [ -S "${RUNTIME_DIR}/bus" ]; then
  export DBUS_SESSION_BUS_ADDRESS="unix:path=${RUNTIME_DIR}/bus"
fi

SOCKET="$(ls -1 "${RUNTIME_DIR}"/wayland-[0-9]* 2>/dev/null | grep -v '\.lock$' | head -n1 || true)"

if [ -n "$SOCKET" ]; then
  export WAYLAND_DISPLAY
  WAYLAND_DISPLAY="$(basename "$SOCKET")"
  OZONE_FLAG="--ozone-platform=wayland"
else
  echo "kiosk-launch: no Wayland socket found in ${RUNTIME_DIR}, falling back to XWayland" >&2
  OZONE_FLAG=""
fi

exec "$CHROMIUM_BIN" \
  $OZONE_FLAG \
  --password-store=basic \
  --window-size=1024,600 \
  --window-position=0,0 \
  --noerrdialogs \
  --disable-session-crashed-bubble \
  --disable-features=TranslateUI \
  --check-for-update-interval=31536000 \
  --autoplay-policy=no-user-gesture-required \
  --app=http://localhost:4173
