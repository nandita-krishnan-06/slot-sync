#!/bin/sh
# Restores a scripts/backup.ps1 folder into a database whose schema is already
# at the backup's Alembic revision (Task 035c). Runs inside the postgres:17
# image, so nothing needs installing; see docs/reference/deploy.md.
#   RESTORE_DATABASE_URL  postgres user's connection string (required)
#   RESTORE_AUTH=1        also restore Supabase Auth accounts (only into a
#                         project whose auth.users is empty)
# The backup folder is mounted at /backup and this folder at /restore.
set -eu
: "${RESTORE_DATABASE_URL:?set RESTORE_DATABASE_URL}"
# The dump sets session_replication_role itself; slotsync_migrator may not,
# so that line goes and the postgres session sets it once at the start.
sed '/session_replication_role/d' /backup/app-data.sql > /tmp/app-data.sql
if [ "${RESTORE_AUTH:-0}" = "1" ]; then
  set -- --file /backup/auth-data.sql
else
  set --
fi
psql "$RESTORE_DATABASE_URL" \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --command 'SET session_replication_role = replica' \
  "$@" \
  --command 'SET ROLE slotsync_migrator' \
  --file /restore/truncate_app.sql \
  --file /tmp/app-data.sql
echo "Restore finished."
