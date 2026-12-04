[CmdletBinding()]
param()

# Regression test for the launch style documented in README.md:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
#
# Windows PowerShell 5.1 leaves $PSScriptRoot empty inside param() defaults when a script with
# [CmdletBinding()] is started with -File. install.ps1 and doctor.ps1 used to take $ZayaDir from
# a param default and died with "The path is not of a legal form." The unit tests never caught it
# because they call the scripts with `& script.ps1` and pass -ZayaDir explicitly.
#
# This file tests the COMMAND LINE, not the function. -ZayaDir is deliberately NOT passed, so the
# body-side default is exercised. -ClaudeDir points at a temp dir so the real ~/.claude is untouched.
#
# Keep this file ASCII-only so Windows PowerShell 5 can parse it without a BOM.

$ErrorActionPreference = 'Stop'
# install.ps1 writes Codex rules to CODEX_HOME when set; clear it so tests write only under their temp dir.
$originalCodexHome = $env:CODEX_HOME
Remove-Item Env:CODEX_HOME -ErrorAction SilentlyContinue
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ("zaya-launch-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot -Force | Out-Null

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw "FAIL: $Message" }
    Write-Output "[PASS] $Message"
}

$shells = @()
if (Get-Command powershell.exe -ErrorAction SilentlyContinue) { $shells += ,@('powershell.exe', 'WindowsPowerShell5') }
if (Get-Command pwsh -ErrorAction SilentlyContinue) { $shells += ,@('pwsh', 'pwsh7') }
Assert-True ($shells.Count -gt 0) 'at least one PowerShell host is available'

try {
    foreach ($shell in $shells) {
        $exe = $shell[0]
        $label = $shell[1]
        $claudeDir = Join-Path $testRoot $label
        New-Item -ItemType Directory -Path $claudeDir -Force | Out-Null

        # install.ps1 via -File, without -ZayaDir
        $installOutput = & $exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repoRoot 'install.ps1') -ClaudeDir $claudeDir -SkipGitConfig 2>&1 | Out-String
        $installExit = $LASTEXITCODE
        Assert-True ($installExit -eq 0) "$label -File install.ps1 exits 0 (was $installExit)"
        Assert-True ($installOutput -notmatch 'not of a legal form') "$label -File install.ps1 resolves ZayaDir"
        Assert-True ($installOutput -match 'settings merged') "$label -File install.ps1 reports a merge"

        $settings = Get-Content -LiteralPath (Join-Path $claudeDir 'settings.json') -Raw | ConvertFrom-Json
        Assert-True ($settings.env.ZAYA_DIR -eq $repoRoot.Replace('\', '/')) "$label -File install.ps1 sets ZAYA_DIR from PSScriptRoot"

        # doctor.ps1 via -File, without -ZayaDir
        $doctorOutput = & $exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repoRoot 'doctor.ps1') -ClaudeDir $claudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
        Assert-True ($doctorOutput -notmatch 'not of a legal form') "$label -File doctor.ps1 resolves ZayaDir"
        Assert-True ($doctorOutput -match 'ZAYA_DIR=') "$label -File doctor.ps1 reports ZAYA_DIR"
        Assert-True ($doctorOutput -notmatch '\[FAIL\]') "$label -File doctor.ps1 reports no FAIL"

        # machine-readable summary, for launch styles that collapse the exit code
        Assert-True ($doctorOutput -match 'RESULT pass=(\d+) fail=(\d+) blocked=(\d+) skip=(\d+)') "$label doctor.ps1 prints a RESULT line"
        Assert-True ([int]$Matches[1] -gt 0) "$label RESULT reports at least one pass"
        Assert-True ([int]$Matches[2] -eq 0) "$label RESULT reports fail=0"
        # skip must be counted, otherwise "everything passed" and "two checks were skipped"
        # produce the same summary line.
        Assert-True ([int]$Matches[4] -eq 3) "$label RESULT reports skip=3 for -SkipAuth -SkipGitConfig without -Automation"

        # -Command style collapses exit 2 to 1, so the RESULT line is the only way to see BLOCKED
        $commandOutput = & $exe -NoProfile -ExecutionPolicy Bypass -Command "& '$(Join-Path $repoRoot 'doctor.ps1')' -ClaudeDir '$claudeDir' -SkipAuth -SkipGitConfig" 2>&1 | Out-String
        Assert-True ($commandOutput -match 'RESULT pass=\d+ fail=0 blocked=\d+ skip=\d+') "$label -Command doctor.ps1 still prints a parsable RESULT line"
    }

    # Re-running the installer must now be byte-identical, not just semantically equal.
    $idemDir = Join-Path $testRoot 'idempotent'
    New-Item -ItemType Directory -Path $idemDir -Force | Out-Null
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $idemDir -SkipGitConfig | Out-Null
    $first = [IO.File]::ReadAllText((Join-Path $idemDir 'settings.json'))
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $idemDir -SkipGitConfig | Out-Null
    $second = [IO.File]::ReadAllText((Join-Path $idemDir 'settings.json'))
    Assert-True ($first -eq $second) 'settings.json is byte-identical after a second install'

    Write-Output 'launch tests passed'
}
finally {
    $env:CODEX_HOME = $originalCodexHome
    Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction SilentlyContinue
}
