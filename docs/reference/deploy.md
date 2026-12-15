# Deploying, backing up and rolling back

How SlotSync reaches production and how to undo a bad release (Task 035c,
plan decisions D1, D2, D4, D7 and D8). Creating the accounts and the first
deploy are Task 035d; this page is the procedure used from then on.

## What runs where

| Part | Host (free tier) | Deploys from |
| --- | --- | --- |
| Web app (Next.js, `apps/web`) | Vercel Hobby | The **Release** workflow's deploy hook only; `apps/web/vercel.json` turns off deploys on every push |
| API (FastAPI, `services/api/Dockerfile`) | Render free web service, one instance | The Release workflow's deploy hook, at the exact commit (`&ref=`); auto-deploy is off in Render |
| Database, Auth, photo Storage | Supabase free project, Mumbai | Alembic migrations in the Release workflow; roles and grants by `scripts/bootstrap_db.py` |
| Sign-up and reset email | Gmail SMTP from a SlotSync-only account, set in Supabase Auth | Supabase dashboard |

Requests flow browser → Vercel (pages, server actions, route handlers) →
Render API → Supabase Postgres. The browser talks to Supabase directly only
for sign-in and to load signed photo URLs.

## Where each secret lives

Nothing below is ever committed. The repository is public, so CI logs are
public too; GitHub masks the secrets listed here.

| Value | Kept in | Used by |
| --- | --- | --- |
| `MIGRATION_DATABASE_URL` (slotsync_migrator, session pooler) | GitHub Environment `production`, secret | Release workflow |
| `RENDER_DEPLOY_HOOK_URL` | GitHub Environment `production`, secret | Release workflow |
| `VERCEL_DEPLOY_HOOK_URL` | GitHub Environment `production`, secret | Release workflow |
| `API_URL`, `WEB_URL` | GitHub Environment `production`, variables (not secret) | Release workflow |
| `DATABASE_URL` (slotsync_app), `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `CORS_ALLOWED_ORIGINS`, `EXTRACTION_IMAGES=false` | Render service environment | API |
| `NEXT_PUBLIC_*` values, `TIMETABLE_IMAGE_IMPORT=off` | Vercel project environment (Production) | Web app |
| Database password for `postgres` | Supabase dashboard only; typed when backing up | `scripts/backup.ps1`, restores |
| Gmail app password | Supabase Auth SMTP settings only | Auth email |

The `production` environment must require the owner's approval
(Settings → Environments → production → Required reviewers), so a release
cannot start without her.

GitHub's runners have no IPv6, and Supabase's direct connection needs it, so
`MIGRATION_DATABASE_URL` uses the **session pooler** host with the user
`slotsync_migrator.<project-ref>`, in the form
`postgresql+psycopg://slotsync_migrator.<ref>:<password>@<pooler-host>:5432/postgres`.

## Releasing

1. Merge the pull request into `main` and wait for its checks to pass.
2. On NEBULA, back up production:
   `& 'D:\Projects\SlotSync\scripts\backup.ps1'`. It asks for the `postgres`
   connection string (session pooler) and writes a dated folder to
   `D:\Projects\SlotSync-backups`, never inside the repository. Keep that
   folder private; it holds students' data.
3. Actions → **Release** → Run workflow on `main`, tick the backup box, and
   approve the `production` environment when GitHub asks.
4. The workflow then, in order:
   1. refuses to run unless the backup box is ticked, the run is on the
      latest `main`, and every check on that commit passed;
   2. runs `alembic upgrade head` on production as `slotsync_migrator`;
   3. deploys the API at that exact commit and waits until
      `/api/v1/health` reports it (up to 20 minutes; a Render free build
      takes several);
   4. deploys the web app and waits until pages send
      `X-SlotSync-Commit` with that commit (up to 15 minutes).
5. Check the run's summary. Task 035e adds the deployed smoke test as the
   last step.

Migrations run before new code on purpose: new code may need the new schema,
and the old code keeps working on it as long as migrations only add
(new tables, nullable columns). A migration that removes or renames
something the running code uses needs two releases: first stop using it,
then remove it.

## Rolling back

Decide what broke first.

**Only the code.** Roll back in the dashboards; no database change is needed
when the release's migration only added things.

- Render: the API service → Events → the previous deploy → Rollback.
- Vercel: the project → Deployments → the previous production deployment →
  Instant Rollback.

The release workflow will then report the old commit; that is expected until
the fix is released. Both buttons are confirmed on the free plans when the
accounts are created (Task 035d).

**A migration, with data intact.** If the migration's `downgrade` is safe,
run it from NEBULA with the migrator's session pooler URL:

```powershell
cd D:\Projects\SlotSync\services\api
$env:MIGRATION_DATABASE_URL = Read-Host 'slotsync_migrator session pooler URL'
uv run --locked alembic downgrade -1
Remove-Item Env:MIGRATION_DATABASE_URL
```

Then roll the code back as above.

**Data damaged or lost.** Restore the backup taken before the release. The
procedure below was rehearsed on local Supabase on 15 December 2026 (see
Rehearsal). It needs Docker Desktop and nothing else installed.

1. Put the database's schema at the backup's revision, written in
   `alembic-revision.txt`: `uv run --locked alembic downgrade <revision>` (or
   `upgrade` on a new, empty project, after `scripts/bootstrap_db.py`).
2. Restore the application data. This empties every `app` table and reloads
   the backup in one transaction, so a failure changes nothing:

   ```powershell
   $backup = 'D:\Projects\SlotSync-backups\<folder>'
   $env:RESTORE_DATABASE_URL = Read-Host 'postgres session pooler URL'
   docker run --rm -e RESTORE_DATABASE_URL `
     -v "${backup}:/backup:ro" -v 'D:\Projects\SlotSync\db\restore:/restore:ro' `
     postgres:17 sh /restore/restore.sh
   Remove-Item Env:RESTORE_DATABASE_URL
   ```

   Only on a brand-new project, whose Auth has no accounts yet, also restore
   the accounts by adding `-e RESTORE_AUTH=1` after `--rm`.
3. Run `scripts/bootstrap_db.py` against production again (with
   `BOOTSTRAP_DATABASE_URL` and both role passwords, as in the README). It
   is idempotent and re-creates grants and the trigger on `auth.users`
   that deletes a person's data with their account.
4. Release again from the matching commit, or roll the code back.

Photos in Supabase Storage are not in the database backup. Losing them
costs each student a re-upload, so the MVP accepts that.

## Rehearsal

On 15 December 2026, on local Supabase (Postgres 17.12, Supabase CLI 3.5.0)
at Alembic revision `292a933f3e3b`:

1. `scripts/rehearse_restore.py seed` created 12 synthetic students
   (300 classes, 48 private busy blocks, 12 holidays, 3 exam periods with 18
   exams, 4 friendships, a group of 12, 8 notifications) and one Auth
   account; `counts` recorded every table.
2. `scripts/backup.ps1` (run with PowerShell 7) wrote the backup folder.
3. **Total loss:** `supabase db reset`, bootstrap, `alembic upgrade` to the
   backup's revision, `restore.sh` with `RESTORE_AUTH=1`, bootstrap again.
   Row counts in every `app` table and `auth.users` matched the originals,
   `alembic check` found no drift, and the account-deletion trigger was back.
4. **Damage in place:** deleted every busy block and renamed every profile,
   then ran `restore.sh` without `RESTORE_AUTH`. Counts matched again and no
   renamed profile remained.

The first attempt, which followed Supabase's whole-database restore guide,
failed because the `postgres` user cannot create objects in the `app`
schema, which `slotsync_migrator` owns. Rebuilding the schema with Alembic and
restoring data only, as `slotsync_migrator`, is why the procedure differs
from that guide.
