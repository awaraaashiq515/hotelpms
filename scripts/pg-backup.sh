#!/usr/bin/env bash
# Full PostgreSQL backup (all hotels) for the OrderMint PMS server.
#
# Usage on the server (host or a container that has pg_dump and DATABASE_URL):
#   DATABASE_URL=postgresql://... BACKUP_DIR=/backups/db ./scripts/pg-backup.sh
#
# Suggested cron (3:30 AM IST daily, keeps 14 days):
#   30 22 * * * DATABASE_URL=... BACKUP_DIR=/backups/db KEEP_DAYS=14 /app/scripts/pg-backup.sh >> /var/log/pg-backup.log 2>&1
#
# Restore (on a NEW/empty database, never straight over live data):
#   pg_restore --no-owner --clean --if-exists -d "$NEW_DATABASE_URL" ordermint-YYYY-MM-DD_HHMM.dump
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups/db}"
KEEP_DAYS="${KEEP_DAYS:-14}"
# pg_dump does not understand Prisma's ?schema=... parameter
DB_URL="${DATABASE_URL%%\?*}"

mkdir -p "$BACKUP_DIR"
STAMP="$(TZ=Asia/Kolkata date +%Y-%m-%d_%H%M)"
OUT="$BACKUP_DIR/ordermint-$STAMP.dump"

pg_dump --format=custom --no-owner --no-privileges --compress=6 --file="$OUT.part" "$DB_URL"
mv "$OUT.part" "$OUT"
# A dump that pg_restore cannot list is broken: fail loudly
pg_restore --list "$OUT" > /dev/null
sha256sum "$OUT" > "$OUT.sha256"

find "$BACKUP_DIR" -name 'ordermint-*.dump*' -type f -mtime +"$KEEP_DAYS" -delete
echo "[pg-backup] OK $(du -h "$OUT" | cut -f1) $OUT"
