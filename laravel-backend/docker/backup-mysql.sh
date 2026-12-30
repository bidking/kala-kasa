#!/usr/bin/env bash
set -euo pipefail

# Daily MySQL backup script for Kala Rasa production VPS (add to crontab)
BACKUP_DIR="${BACKUP_DIR:-/var/backups/kala-rasa}"
DATE_STAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

docker compose exec -T mysql mysqldump \
  -u"${DB_USERNAME:-kala_rasa}" \
  -p"${DB_PASSWORD}" \
  "${DB_DATABASE:-kala_rasa}" | gzip > "${BACKUP_DIR}/kala_rasa_${DATE_STAMP}.sql.gz"

# Retain backups for 14 days
find "$BACKUP_DIR" -name "kala_rasa_*.sql.gz" -mtime +14 -delete
echo "Backup completed: ${BACKUP_DIR}/kala_rasa_${DATE_STAMP}.sql.gz"
