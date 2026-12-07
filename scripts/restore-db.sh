#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Define DATABASE_URL antes de restaurar.}"
FILE="${1:?Uso: $0 <ficheiro.dump>}"

if [ ! -f "$FILE" ]; then
  echo "Ficheiro não encontrado: $FILE" >&2
  exit 1
fi

echo "A restaurar $FILE. A aplicação deve estar parada."
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "$FILE"
echo "Restore concluído. Confirma o schema com: pnpm db:migrate"
