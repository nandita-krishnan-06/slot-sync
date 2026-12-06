# Run with Windows PowerShell 5.1 or later after installing both projects.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$repoRoot = Split-Path -Parent $PSScriptRoot
$failed = New-Object 'System.Collections.Generic.List[string]'

function Invoke-Check {
    param([string]$Name, [string]$Command, [string[]]$Arguments)

    Write-Host "`n==> $Name"
    try {
        & $Command @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "$Command exited with code $LASTEXITCODE."
        }
    } catch {
        $failed.Add($Name)
        Write-Host "FAILED: $Name. $($_.Exception.Message)"
    }
}

Push-Location (Join-Path $repoRoot 'services/api')
try {
    # Check the locked environment without syncing it or accessing package indexes.
    Invoke-Check 'API lock and environment' 'uv' @('--no-cache', '--offline', 'sync', '--check', '--locked', '--python', '3.13', '--no-python-downloads')
    $apiPython = Join-Path $PWD.Path '.venv/Scripts/python.exe'
    Invoke-Check 'API Ruff lint' $apiPython @('-m', 'ruff', 'check', '.')
    Invoke-Check 'API Ruff format' $apiPython @('-m', 'ruff', 'format', '--check', '.')
    Invoke-Check 'API pytest' $apiPython @('-m', 'pytest')
} finally {
    Pop-Location
}

Push-Location (Join-Path $repoRoot 'apps/web')
try {
    $tsconfigHash = (Get-FileHash -LiteralPath 'tsconfig.json').Hash
    Invoke-Check 'Web lint' 'npm.cmd' @('run', 'lint')
    Invoke-Check 'Web type check' 'npm.cmd' @('run', 'typecheck')
    Invoke-Check 'Web Vitest' 'npm.cmd' @('test')
    Invoke-Check 'Web production build' 'npm.cmd' @('run', 'build')

    # Next.js can update tsconfig during type generation or build. Surface it for review.
    if ((Get-FileHash -LiteralPath 'tsconfig.json').Hash -ne $tsconfigHash) {
        $failed.Add('Web tsconfig stability')
        Write-Host 'FAILED: Next.js changed apps/web/tsconfig.json. Review the change.'
    }
    Invoke-Check 'Web Prettier format' 'npm.cmd' @('run', 'format:check')
} finally {
    Pop-Location
}

if ($failed.Count -gt 0) {
    Write-Host "`nFailed checks: $($failed -join ', ')"
    exit 1
}

Write-Host "`nAll verification checks passed."
exit 0
