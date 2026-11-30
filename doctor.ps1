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

# Initialise explicitly. When this script is invoked with `& doctor.ps1` instead of `-File`, an
# unassigned variable resolves to the CALLER's variable of the same name, so a caller that happens
# to have its own $settings would make the checks below inspect the wrong object.
$settings = $null
$settingsRaw = $null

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
        if ($settingsRaw -match [regex]::Escape('hooks/pre-tool-guard.sh')) {
            Report-Pass 'PreToolUse guard registered'
        }
        else {
            Report-Fail 'PreToolUse guard is not registered (run install.ps1)'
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

foreach ($skillName in @('ln', 'digest', 'zplan', 'zverify')) {
    $skillPath = Join-Path $resolvedClaudeDir "skills\$skillName\SKILL.md"
    if (Test-Path -LiteralPath $skillPath -PathType Leaf) {
        Report-Pass "skill: $skillName"
    }
    else {
        Report-Fail "skill missing: $skillName"
    }
}

# The installer migrates only exact known legacy copies. Customized retired skills are preserved
# to avoid data loss, so doctor must name any copy that still needs a human decision.
#   verify -> renamed to zverify (collided with Claude Code's built-in /verify)
#   plan3  -> renamed to zplan (the "always produce 3 options" rule was retired 2026-09-04)
$retiredSkills = @{
    'verify' = 'renamed to /zverify; it also collides with the built-in command'
    'plan3'  = 'renamed to /zplan; the old copy still tells the model to always produce 3 options'
}
$staleSkills = @()
foreach ($retiredName in @($retiredSkills.Keys | Sort-Object)) {
    if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir "skills\$retiredName\SKILL.md")) {
        $staleSkills += "$retiredName ($($retiredSkills[$retiredName]))"
    }
}
if ($staleSkills.Count -eq 0) {
    Report-Pass 'no retired zaya skill left behind'
}
else {
    Report-Fail ("retired zaya skill still installed (delete it from " + (Join-Path $resolvedClaudeDir 'skills') + "): " + ($staleSkills -join '; '))
}

if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir 'agents\reviewer.md') -PathType Leaf) {
    Report-Pass 'agent: reviewer'
}
else {
    Report-Fail 'agent missing: reviewer'
}

if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir 'agents\marketer.md') -PathType Leaf) {
    Report-Pass 'agent: marketer'
}
else {
    Report-Fail 'agent missing: marketer'
}

if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir 'agents\analyst.md') -PathType Leaf) {
    Report-Pass 'agent: analyst'
}
else {
    Report-Fail 'agent missing: analyst'
}

if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir 'agents\release.md') -PathType Leaf) {
    Report-Pass 'agent: release'
}
else {
    Report-Fail 'agent missing: release'
}

if (Test-Path -LiteralPath (Join-Path $resolvedClaudeDir 'agents\content.md') -PathType Leaf) {
    Report-Pass 'agent: content'
}
else {
    Report-Fail 'agent missing: content'
}

if (Test-Path -LiteralPath (Join-Path $resolvedZayaDir 'hooks\session-start.sh') -PathType Leaf) {
    Report-Pass 'SessionStart hook script present'
}
else {
    Report-Fail 'SessionStart hook script missing'
}

# Every registered hook that points into ZAYA_DIR must reference a file that exists.
# The installer removes the known LN Stop guard, but doctor still detects a dangling copy if a
# custom settings shape prevented migration or settings were edited independently.
$danglingHooks = @()
$unresolvedHooks = @()
$settingsReadable = ($null -ne $settings)
if ($settingsReadable -and $null -ne $settings.hooks) {
    foreach ($eventName in @($settings.hooks.PSObject.Properties.Name)) {
        foreach ($group in @($settings.hooks.$eventName)) {
            foreach ($hook in @($group.hooks)) {
                $hookCommand = ([string]$hook.command).Replace('"', '')
                # $ZAYA_DIR, ${ZAYA_DIR}, and the already-resolved absolute path all appear in the wild.
                $hookRelative = $null
                if ($hookCommand -match '\$\{?ZAYA_DIR\}?[/\\]+([^\s"'']+)') {
                    $hookRelative = $Matches[1]
                }
                elseif ($hookCommand -match ([regex]::Escape($portableZayaDir) + '[/\\]+([^\s"'']+)')) {
                    $hookRelative = $Matches[1]
                }
                elseif ($hookCommand -match ([regex]::Escape($resolvedZayaDir) + '[/\\]+([^\s"'']+)')) {
                    $hookRelative = $Matches[1]
                }
                if ($hookRelative) {
                    if (-not (Test-Path -LiteralPath (Join-Path $resolvedZayaDir $hookRelative))) {
                        $danglingHooks += "$eventName -> $hookRelative"
                    }
                }
                elseif ($hookCommand -match 'ZAYA_DIR') {
                    # The command clearly targets ZAYA_DIR but this script could not work out which
                    # file (e.g. $env:ZAYA_DIR, or a shell expansion). Unresolved is not verified.
                    $unresolvedHooks += "$eventName -> $hookCommand"
                }
            }
        }
    }
}
if (-not $settingsReadable) {
    # Not checked is not the same as passed.
    Report-Skip 'hook targets (settings were missing or unreadable)'
}
elseif ($danglingHooks.Count -eq 0 -and $unresolvedHooks.Count -gt 0) {
    Report-Skip ("hook targets could not be resolved: " + ($unresolvedHooks -join '; '))
}
elseif ($danglingHooks.Count -eq 0) {
    Report-Pass 'no hook points at a missing script'
}
else {
    Report-Fail ("hook points at a missing script (remove it from settings.json): " + ($danglingHooks -join '; '))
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
