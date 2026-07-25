#!/usr/bin/env bash
# Automatic software updates: pull, rebuild, restart. Wired to cron by
# install-pi.sh to run nightly. Only does anything if the working tree is
# clean and there are actually new commits, so it won't clobber local edits
# you're mid-way through.

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

if [ ! -d .git ]; then
  echo "$(date): not a git checkout, skipping update"
  exit 0
fi

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "$(date): local changes present, skipping update"
  exit 0
fi

git fetch --quiet origin
LOCAL="$(git rev-parse @)"
REMOTE="$(git rev-parse '@{u}' 2>/dev/null || echo "$LOCAL")"

if [ "$LOCAL" = "$REMOTE" ]; then
  echo "$(date): already up to date"
  exit 0
fi

echo "$(date): updating $LOCAL -> $REMOTE"
git pull --quiet --ff-only

npm install --silent
npm run build

if [ -d sync/.venv ]; then
  ./sync/.venv/bin/pip install --quiet -r sync/requirements.txt
fi

sudo systemctl restart wall-calendar-web.service
sudo systemctl restart wall-calendar-kiosk.service

echo "$(date): update complete"
