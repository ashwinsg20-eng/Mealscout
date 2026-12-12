#!/usr/bin/env bash
# Installs the daily backup (02:30) and the 5-minute health check. Safe to run twice.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HOME/mealscout-backups"
( crontab -l 2>/dev/null | grep -v 'deploy/oracle/backup.sh' | grep -v 'deploy/oracle/healthcheck.sh'
  echo "30 2 * * * bash $HERE/backup.sh >> $HOME/mealscout-backups/backup.log 2>&1"
  echo "*/5 * * * * bash $HERE/healthcheck.sh"
) | crontab -
crontab -l
