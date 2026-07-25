#!/usr/bin/env bash
# True backlight/HDMI power control, separate from the in-app sleep dimming.
#
# The app's sleep mode dims the UI and wakes instantly on touch, which is what
# you usually want. This script actually cuts the display output, which saves
# power and kills the glow completely -- better for a bedroom or hallway, but
# it takes a couple of seconds to come back.
#
# Usage:
#   ./screen-power.sh off
#   ./screen-power.sh on
#
# Wire it to cron if you want hard power scheduling, e.g.:
#   0 22 * * * /home/pi/wall-calendar/scripts/screen-power.sh off
#   0 7  * * * /home/pi/wall-calendar/scripts/screen-power.sh on

set -euo pipefail

ACTION="${1:-}"

if [[ "$ACTION" != "on" && "$ACTION" != "off" ]]; then
  echo "Usage: $0 [on|off]" >&2
  exit 1
fi

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-1}"
export DISPLAY="${DISPLAY:-:0}"

# Pi OS Bookworm and later default to Wayland (labwc/wayfire) on the Pi 5,
# so try wlr-randr first and fall back to the X11 and vcgencmd paths.
if command -v wlr-randr >/dev/null 2>&1; then
  OUTPUT="$(wlr-randr | head -n1 | cut -d' ' -f1)"
  if [[ "$ACTION" == "off" ]]; then
    wlr-randr --output "$OUTPUT" --off
  else
    wlr-randr --output "$OUTPUT" --on
  fi
  exit 0
fi

if command -v xset >/dev/null 2>&1 && xset q >/dev/null 2>&1; then
  if [[ "$ACTION" == "off" ]]; then
    xset dpms force off
  else
    xset dpms force on
    xset s reset
  fi
  exit 0
fi

if command -v vcgencmd >/dev/null 2>&1; then
  if [[ "$ACTION" == "off" ]]; then
    vcgencmd display_power 0
  else
    vcgencmd display_power 1
  fi
  exit 0
fi

echo "No supported display control tool found (wlr-randr, xset, vcgencmd)." >&2
exit 1
