[CmdletBinding()]
param(
    [string]$ZayaDir,
    [string]$ClaudeDir,
    [switch]$SkipAuth,
    [switch]$SkipGitConfig
)

$ErrorActionPreference = 'Continue'
$script:Passes = 0
$script:Failures = 0
$script:Blocked = 0
$script:Skipped = 0

# Windows PowerShell 5.1 leaves $PSScriptRoot empty inside param() defaults when the script is
# started with -File and [CmdletBinding()] is present. Resolve the defaults in the body instead,
# so the documented `powershell.exe -File .\doctor.ps1` works. Do not move these back up.
if ([string]::IsNullOrWhiteSpace($ZayaDir)) { $ZayaDir = $PSScriptRoot }
if ([string]::IsNullOrWhiteSpace($ClaudeDir)) { $ClaudeDir = Join-Path $HOME '.claude' }
if ([string]::IsNullOrWhiteSpace($ZayaDir)) { throw 'ZayaDir could not be resolved; pass -ZayaDir explicitly.' }

function Report-Pass([string]$Message) { Write-Output "[PASS] $Message"; $script:Passes++ }
function Report-Fail([string]$Message) { Write-Output "[FAIL] $Message"; $script:Failures++ }
function Report-Blocked([string]$Message) { Write-Output "[BLOCKED] $Message"; $script:Blocked++ }
function Report-Skip([string]$Message) { Write-Output "[SKIP] $Message"; $script:Skipped++ }

$resolvedZayaDir = [IO.Path]::GetFullPath($ZayaDir)
$resolvedClaudeDir = [IO.Path]::GetFullPath($ClaudeDir)
$portableZayaDir = $resolvedZayaDir.Replace('\', '/')

if (Get-Command claude -ErrorAction SilentlyContinue) {
    Report-Pass 'Claude Code installed'
}
else {
    Report-Fail 'Claude Code is not installed or not on PATH'
}

if ($SkipAuth) {
    Report-Skip 'Claude authentication'
}
elseif (Get-Command claude -ErrorAction SilentlyContinue) {
    $authOutput = (& claude auth status 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -eq 0 -and $authOutput -notmatch 'not logged in') {
        Report-Pass 'Claude authenticated'
    }
    else {
        Report-Blocked "Claude authentication: $authOutput"
    }
}

$settingsPath = Join-Path $resolvedClaudeDir 'settings.json'
if (-not (Test-Path -LiteralPath $settingsPath -PathType Leaf)) {
    Report-Fail "settings missing: $settingsPath"
}
else {
    try {
        $settingsRaw = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8
        $settings = $settingsRaw | ConvertFrom-Json
        if ($settings.env.ZAYA_DIR -eq $portableZayaDir) {
            Report-Pass "ZAYA_DIR=$portableZayaDir"
        }
        else {
            Report-Fail 'ZAYA_DIR is missing or points elsewhere'
        }
        if ($settingsRaw -match [regex]::Escape('hooks/session-start.sh')) {
            Report-Pass 'SessionStart registered'
        }
        else {
            Report-Fail 'SessionStart is not registered'
        }
        if ($settingsRaw -match [regex]::Escape('hooks/stop-guard.ps1')) {
            Report-Pass 'deterministic Stop guard registered'
        }
        else {
            Report-Fail 'deterministic Stop guard is not registered'
        }
    }
    catch {
        Report-Fail "settings are invalid JSON: $($_.Exception.Message)"
    }
}

$rulesPath = Join-Path $resolvedClaudeDir 'CLAUDE.md'
if ((Test-Path -LiteralPath $rulesPath) -and (Get-Content -LiteralPath $rulesPath -Raw) -match [regex]::Escape("@$portableZayaDir/rules/global.md")) {
    Report-Pass 'global rule registered'
}
else {
    Report-Fail 'global rule is not registered'
}

foreach ($skillName in @('ln', 'digest', 'plan3', 'zverify')) {
    $skillPath = Join-Path $resolvedClaudeDir "skills\$skillName\SKILL.md"
    if (Test-Path -LiteralPath $skillPath -PathType Leaf) {
        Report-Pass "skill: $skillName"
    }
    else {
        Report-Fail "skill missing: $skillName"
    }
}

if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir 'skills\verify\SKILL.md')) {
    Report-Fail 'legacy zaya /verify still exists and collides with the built-in command'
}
else {
    Report-Pass 'no legacy /verify collision'
}

if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir 'agents\reviewer.md') -PathType Leaf) {
    Report-Pass 'agent: reviewer'
}
else {
    Report-Fail 'agent missing: reviewer'
}

if ((Get-Command powershell.exe -ErrorAction SilentlyContinue) -and (Test-Path -LiteralPath (Join-Path $resolvedZayaDir 'hooks\stop-guard.ps1'))) {
    Report-Pass 'Stop guard runtime available'
}
else {
    Report-Fail 'Stop guard runtime unavailable'
}

if ($SkipGitConfig) {
    Report-Skip 'git core.hooksPath'
}
else {
    $hooksPath = (& git config --global --get core.hooksPath 2>$null | Out-String).Trim().Replace('\', '/')
    if ($hooksPath -eq "$portableZayaDir/git-hooks") {
        Report-Pass "git core.hooksPath=$hooksPath"
    }
    else {
        Report-Fail "git core.hooksPath is '$hooksPath'"
    }
}

# Machine-readable summary. Some launch styles collapse the exit code (`-Command` turns 2 into 1),
# so callers must be able to tell FAIL from BLOCKED by parsing this line instead.
Write-Output ("RESULT pass={0} fail={1} blocked={2} skip={3}" -f $script:Passes, $script:Failures, $script:Blocked, $script:Skipped)

if ($script:Failures -gt 0) { exit 1 }
if ($script:Blocked -gt 0) { exit 2 }
exit 0
