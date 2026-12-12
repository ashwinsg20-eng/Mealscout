#!/usr/bin/env bash
# Daily MongoDB backup on the VM; keeps the last 14. Install once with:
#   (crontab -l 2>/dev/null; echo "30 2 * * * bash $HOME/mealscout/deploy/oracle/backup.sh >> $HOME/mealscout-backups/backup.log 2>&1") | crontab -
# Backups contain user accounts: keep them private.
set -euo pipefail
DEST="$HOME/mealscout-backups"; mkdir -p "$DEST"; chmod 700 "$DEST"
FILE="$DEST/mealscout-$(date +%Y%m%d-%H%M).archive.gz"
docker exec mealscout-mongo-1 mongodump --db mealscout --archive --gzip > "$FILE"
ls -1t "$DEST"/mealscout-*.archive.gz | tail -n +15 | xargs -r rm --
echo "$(date -Is) backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
# Restore (into an empty database):  docker exec -i mealscout-mongo-1 mongorestore --archive --gzip < FILE
