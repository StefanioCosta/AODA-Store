#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Define DATABASE_URL antes de correr o backup.}"
BACKUP_DIR="${BACKUP_DIR:-backups/db}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date +%Y-%m-%d_%H%M%S)"
FILE="$BACKUP_DIR/aoda-$STAMP.dump"

pg_dump "$DATABASE_URL" --format=custom --no-owner --file="$FILE"
pg_restore --list "$FILE" >/dev/null
chmod 600 "$FILE"

find "$BACKUP_DIR" -type f -name 'aoda-*.dump' -mtime +"$KEEP_DAYS" -delete

echo "Backup criado e verificado: $FILE"
