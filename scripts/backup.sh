#!/usr/bin/env bash
# Weekly database backup for the SLS Workforce system.
#
# Usage:  DATABASE_URL="postgresql://postgres:PASSWORD@db.YOUR-PROJECT.supabase.co:5432/postgres" ./scripts/backup.sh
# The connection string is in Supabase > Project Settings > Database > Connection string.
# Requires the PostgreSQL client tools (pg_dump). Keep the backup files somewhere safe and private:
# they contain personal information.
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "Set DATABASE_URL first (see the comment at the top of this file)." >&2
  exit 1
fi

mkdir -p backups
FILE="backups/sls-$(date +%Y-%m-%d-%H%M).sql.gz"
pg_dump --no-owner --no-privileges --schema=public "$DATABASE_URL" | gzip > "$FILE"
echo "Backup written to $FILE"
echo "Reminder: uploaded CVs and documents live in the Supabase 'documents' storage bucket and must be downloaded separately."
