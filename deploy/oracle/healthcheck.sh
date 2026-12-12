#!/usr/bin/env bash
# Health monitor, run by cron every 5 minutes (installed by install-cron.sh).
# Checks the public /api/ready endpoint; on failure restarts the stack and logs what happened.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
DOMAIN="$(grep -E '^DOMAIN=' .env | cut -d= -f2-)"
LOG="$HOME/mealscout-health.log"
ok() { curl -fsS --max-time 20 "https://$DOMAIN/api/ready" 2>/dev/null | grep -q '"ready":true'; }
if ok; then exit 0; fi
sleep 30; if ok; then exit 0; fi                       # ignore one-off blips
echo "$(date -Is) not ready: $(docker compose ps --format '{{.Service}}={{.State}}' | tr '\n' ' ')" >> "$LOG"
docker compose up -d >> "$LOG" 2>&1                    # starts anything that stopped
sleep 60; if ok; then echo "$(date -Is) recovered after 'up -d'" >> "$LOG"; exit 0; fi
docker compose restart backend ai >> "$LOG" 2>&1
sleep 90; if ok; then echo "$(date -Is) recovered after restart" >> "$LOG"; else echo "$(date -Is) STILL DOWN, needs attention" >> "$LOG"; fi
tail -n 500 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
