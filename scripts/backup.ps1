# Back up the production database before a migration (Task 035c, plan D8).
#
# Run on your own computer with the Supabase CLI installed. Supabase's free
# plan keeps no backups you can download, so this is the safety net. The
# files hold real students' data: they are written outside the repository
# (which is public) and must never be committed, uploaded to CI or shared.
#
#   & 'D:\Projects\SlotSync\scripts\backup.ps1'
#
# The connection string is the production database's direct connection
# (Project Settings > Database), user postgres. It is read from
# SLOTSYNC_BACKUP_DATABASE_URL if set, otherwise asked for and not stored.
# Restoring is described in docs/reference/deploy.md.
param(
    [string]$OutDir = 'D:\Projects\SlotSync-backups'
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Split-Path -Parent $PSScriptRoot)).Path

$full = [System.IO.Path]::GetFullPath($OutDir)
if ($full.StartsWith($repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to write a backup inside the repository ($repoRoot). Choose another -OutDir."
}

$url = $env:SLOTSYNC_BACKUP_DATABASE_URL
if (-not $url) {
    $secure = Read-Host 'Production database connection string (postgres user)' -AsSecureString
    $url = [System.Net.NetworkCredential]::new('', $secure).Password
}
if ($url -notmatch '^postgres(ql)?://') {
    throw 'That is not a postgresql:// connection string.'
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dir = Join-Path $full $stamp
New-Item -ItemType Directory -Path $dir -Force | Out-Null

# Data for restoring: application data and Supabase Auth accounts, as COPY
# statements. The schema and roles are kept for reference only: Alembic and
# scripts/bootstrap_db.py rebuild those (see docs/reference/deploy.md).
$dumps = @(
    @{ Name = 'app-data.sql'; Args = @('--data-only', '--use-copy', '-s', 'app') },
    @{ Name = 'auth-data.sql'; Args = @('--data-only', '--use-copy', '-s', 'auth') },
    @{ Name = 'schema.sql'; Args = @() },
    @{ Name = 'roles.sql'; Args = @('--role-only') }
)
foreach ($dump in $dumps) {
    $file = Join-Path $dir $dump.Name
    Write-Host "==> $($dump.Name)"
    & supabase db dump "--remote=$url" @($dump.Args) -f $file
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $file) -or (Get-Item $file).Length -eq 0) {
        throw "supabase db dump failed for $($dump.Name). Do not migrate until a backup succeeds."
    }
}

# The schema version this data belongs to. A restore first brings the
# database to this Alembic revision.
$lines = Get-Content (Join-Path $dir 'app-data.sql')
$at = [Array]::FindIndex($lines, [Predicate[string]] { param($l) $l -like 'COPY "app"."alembic_version"*' })
if ($at -lt 0) {
    throw 'app-data.sql has no alembic_version row. Is this the SlotSync database?'
}
$revision = $lines[$at + 1].Trim()
Set-Content -Path (Join-Path $dir 'alembic-revision.txt') -Value $revision

Write-Host ''
Write-Host "Backup written to $dir"
Write-Host "Alembic revision: $revision"
Write-Host 'Keep this folder private. Tick the backup box when you start the Release workflow.'
