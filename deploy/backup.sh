#!/usr/bin/env bash
# Daily 24/7 backup for GT Galaxy PostgreSQL + uploaded photos/KYC files.
# Add to Linux crontab:
#   0 3 * * * /opt/gtgalaxy/deploy/backup.sh >> /var/log/gtgalaxy-backup.log 2>&1

set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/gtgalaxy}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y-%m-%d_%H-%M-%S)"

mkdir -p "$BACKUP_DIR"

cd "$PROJECT_DIR"

echo "[$(date -u +%FT%TZ)] Starting GT Galaxy backup..."

# 1. PostgreSQL compressed logical dump
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | gzip -9 > "${BACKUP_DIR}/postgres_${STAMP}.sql.gz"

# 2. Persistent uploads archive (profile photos + KYC files)
docker compose exec -T backend tar -czf - -C /data uploads \
  > "${BACKUP_DIR}/uploads_${STAMP}.tar.gz"

# 3. Verify non-empty backup files
test -s "${BACKUP_DIR}/postgres_${STAMP}.sql.gz"
test -s "${BACKUP_DIR}/uploads_${STAMP}.tar.gz"

# 4. Prune old local backups
find "$BACKUP_DIR" -type f \( -name 'postgres_*.sql.gz' -o -name 'uploads_*.tar.gz' \) -mtime +"$RETENTION_DAYS" -delete

echo "[$(date -u +%FT%TZ)] Backup complete: ${BACKUP_DIR}/postgres_${STAMP}.sql.gz & uploads_${STAMP}.tar.gz"
