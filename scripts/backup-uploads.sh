#!/usr/bin/env bash
set -euo pipefail

UPLOADS_DIR="${UPLOADS_DIR:-uploads}"
BACKUP_DIR="${BACKUP_DIR:-backups/uploads}"
KEEP_DAYS="${KEEP_DAYS:-14}"

if [ ! -d "$UPLOADS_DIR" ]; then
  echo "A pasta de uploads não existe: $UPLOADS_DIR" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date +%Y-%m-%d_%H%M%S)"
FILE="$BACKUP_DIR/uploads-$STAMP.tar.gz"

tar -czf "$FILE" -C "$(dirname "$UPLOADS_DIR")" "$(basename "$UPLOADS_DIR")"
chmod 600 "$FILE"

find "$BACKUP_DIR" -type f -name 'uploads-*.tar.gz' -mtime +"$KEEP_DAYS" -delete

echo "Backup de uploads criado: $FILE"
