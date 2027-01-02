[CmdletBinding()]
param(
    [string]$ZayaDir,
    [string]$ClaudeDir,
    [string]$CodexDir,
    [switch]$SkipGitConfig,
    [switch]$ForceGitConfig,
    [switch]$PruneRetiredDenyRules,
    [switch]$Automation
)

$ErrorActionPreference = 'Stop'

# Windows PowerShell 5.1 leaves $PSScriptRoot empty inside param() defaults when the script is
# started with -File and [CmdletBinding()] is present. Resolve the defaults in the body instead,
# so the documented `powershell.exe -File .\install.ps1` works. Do not move these back up.
if ([string]::IsNullOrWhiteSpace($ZayaDir)) { $ZayaDir = $PSScriptRoot }
if ([string]::IsNullOrWhiteSpace($ClaudeDir)) { $ClaudeDir = Join-Path $HOME '.claude' }
# Codex reads its global rules from $CODEX_HOME/AGENTS.md (default ~/.codex). Without CODEX_HOME, use the
# sibling of ClaudeDir so a test that passes a temporary ClaudeDir never writes into the real home directory.
if ([string]::IsNullOrWhiteSpace($CodexDir)) { $CodexDir = $env:CODEX_HOME }
if ([string]::IsNullOrWhiteSpace($CodexDir)) { $CodexDir = Join-Path (Split-Path -Parent ([IO.Path]::GetFullPath($ClaudeDir))) '.codex' }
if ([string]::IsNullOrWhiteSpace($ZayaDir)) { throw 'ZayaDir could not be resolved; pass -ZayaDir explicitly.' }

function ConvertTo-Hashtable {
    param($Value)

    if ($null -eq $Value) { return $null }
    if ($Value -is [System.Collections.IDictionary]) {
        $result = @{}
        foreach ($key in $Value.Keys) {
            $result[$key] = ConvertTo-Hashtable $Value[$key]
        }
        return $result
    }
    if ($Value -is [System.Management.Automation.PSCustomObject]) {
        $result = @{}
        foreach ($property in $Value.PSObject.Properties) {
            $result[$property.Name] = ConvertTo-Hashtable $property.Value
        }
        return $result
    }
    if ($Value -is [System.Collections.IEnumerable] -and $Value -isnot [string]) {
        $items = @()
        foreach ($item in $Value) {
            $items += ,(ConvertTo-Hashtable $item)
        }
        return ,$items
    }
    return $Value
}

function ConvertTo-CanonicalValue {
    param($Value)

    if ($null -eq $Value) { return $null }
    if ($Value -is [System.Collections.IDictionary]) {
        $result = [ordered]@{}
        foreach ($key in @($Value.Keys | Sort-Object)) {
            $result[$key] = ConvertTo-CanonicalValue $Value[$key]
        }
        return $result
    }
    if ($Value -is [System.Management.Automation.PSCustomObject]) {
        $result = [ordered]@{}
        foreach ($property in @($Value.PSObject.Properties | Sort-Object Name)) {
            $result[$property.Name] = ConvertTo-CanonicalValue $property.Value
        }
        return $result
    }
    if ($Value -is [System.Collections.IEnumerable] -and $Value -isnot [string]) {
        $items = @()
        foreach ($item in $Value) {
            $items += ,(ConvertTo-CanonicalValue $item)
        }
        return ,$items
    }
    return $Value
}

function Get-CanonicalFingerprint {
    param($Value)
    return (ConvertTo-CanonicalValue $Value) | ConvertTo-Json -Depth 100 -Compress
}

function Get-NormalizedContentHash {
    param([string]$Path)

    $content = [IO.File]::ReadAllText($Path).TrimStart([char]0xFEFF).Replace("`r`n", "`n").TrimEnd("`r", "`n")
    $bytes = [Text.Encoding]::UTF8.GetBytes($content)
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        return ([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant()
    }
    finally {
        $sha.Dispose()
    }
}

function Remove-RetiredZayaStopGuard {
    param(
        [hashtable]$Settings,
        [string]$PortableZayaDir,
        [string]$ResolvedZayaDir
    )

    if (-not $Settings.ContainsKey('hooks') -or $Settings.hooks -isnot [hashtable] -or -not $Settings.hooks.ContainsKey('Stop')) {
        return 0
    }

    $portableRoot = $PortableZayaDir.TrimEnd('/').ToLowerInvariant()
    $resolvedRoot = $ResolvedZayaDir.Replace('\', '/').TrimEnd('/').ToLowerInvariant()
    $keptGroups = @()
    $removedCount = 0

    foreach ($group in @($Settings.hooks.Stop)) {
        if ($group -isnot [hashtable] -or -not $group.ContainsKey('hooks')) {
            $keptGroups += ,$group
            continue
        }

        $keptHooks = @()
        foreach ($hook in @($group.hooks)) {
            $command = if ($hook -is [hashtable] -and $hook.ContainsKey('command')) { [string]$hook.command } else { '' }
            $normalizedCommand = $command.Replace('\', '/').Replace('"', '').ToLowerInvariant()
            $targetsRetiredGuard = $normalizedCommand -match '/hooks/stop-guard\.ps1(?:\s|$)'
            $targetsThisZaya = (
                $normalizedCommand -match '\$\{?zaya_dir\}?' -or
                $normalizedCommand.Contains($portableRoot) -or
                $normalizedCommand.Contains($resolvedRoot)
            )

            if ($targetsRetiredGuard -and $targetsThisZaya) {
                $removedCount++
            }
            else {
                $keptHooks += ,$hook
            }
        }

        if ($keptHooks.Count -gt 0) {
            $group.hooks = $keptHooks
            $keptGroups += ,$group
        }
    }

    if ($keptGroups.Count -gt 0) {
        $Settings.hooks.Stop = $keptGroups
    }
    else {
        $Settings.hooks.Remove('Stop') | Out-Null
    }

    return $removedCount
}

function Remove-RetiredZayaDenyRules {
    param([hashtable]$Settings)

    if (
        -not $Settings.ContainsKey('permissions') -or
        $Settings.permissions -isnot [hashtable] -or
        -not $Settings.permissions.ContainsKey('deny')
    ) {
        return 0
    }

    $retiredRules = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($rule in @(
        'Bash(rm -fR:*)',
        'Bash(rm -r -f:*)',
        'Bash(rm -f -r:*)',
        'Bash(rm -R -f:*)',
        'Bash(rm -f -R:*)',
        'Bash(rm --recursive:*)',
        'Bash(rm --force:*)'
    )) {
        $retiredRules.Add($rule) | Out-Null
    }

    $existingRules = @($Settings.permissions.deny)
    $keptRules = @($existingRules | Where-Object { -not $retiredRules.Contains([string]$_) })
    $Settings.permissions.deny = $keptRules
    return ($existingRules.Count - $keptRules.Count)
}

function Move-KnownLegacySkill {
    param(
        [string]$SkillsDir,
        [string]$ClaudeDir,
        [string]$Name,
        [string]$KnownHash,
        [string]$Replacement
    )

    $legacyPath = Join-Path $SkillsDir $Name
    if (-not (Test-Path -LiteralPath $legacyPath)) { return }

    $legacySkillFile = Join-Path $legacyPath 'SKILL.md'
    $legacyChildren = @(Get-ChildItem -LiteralPath $legacyPath -Force)
    $isUnmodifiedLegacy = (
        (Test-Path -LiteralPath $legacySkillFile -PathType Leaf) -and
        $legacyChildren.Count -eq 1 -and
        $legacyChildren[0].Name -eq 'SKILL.md' -and
        (Get-NormalizedContentHash $legacySkillFile) -eq $KnownHash
    )

    if (-not $isUnmodifiedLegacy) {
        Write-Warning "Custom /$Name was not changed; review it manually before using /$Replacement`: $legacyPath"
        return
    }

    $backupRoot = Join-Path $ClaudeDir 'zaya-backups'
    New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
    $backupPath = Join-Path $backupRoot ($Name + '-' + (Get-Date -Format 'yyyyMMdd-HHmmssfff'))
    $legacyItem = Get-Item -LiteralPath $legacyPath -Force
    if ($legacyItem.LinkType) {
        New-Item -ItemType Directory -Path $backupPath -Force | Out-Null
        Copy-Item -Path (Join-Path $legacyPath '*') -Destination $backupPath -Recurse -Force
        Remove-Item -LiteralPath $legacyPath -Force
    }
    else {
        Move-Item -LiteralPath $legacyPath -Destination $backupPath
    }
    Write-Output "[MIGRATED] legacy /$Name moved to: $backupPath"
}

function Merge-Hashtable {
    param(
        [hashtable]$Base,
        [hashtable]$Overlay
    )

    foreach ($key in $Overlay.Keys) {
        if (
            $Base.ContainsKey($key) -and
            $Base[$key] -is [hashtable] -and
            $Overlay[$key] -is [hashtable]
        ) {
            Merge-Hashtable -Base $Base[$key] -Overlay $Overlay[$key]
        }
        elseif (
            $Base.ContainsKey($key) -and
            $Base[$key] -is [array] -and
            $Overlay[$key] -is [array]
        ) {
            $combined = @()
            # Ordinal, NOT a plain @{} hashtable: PowerShell hashtable keys are case-insensitive,
            # so "Bash(rm -rf:*)" and "Bash(rm -Rf:*)" would collide and the second would be
            # dropped without a word. Measured: the -Rf deny rules never reached settings.json.
            $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
            foreach ($item in @($Base[$key]) + @($Overlay[$key])) {
                $fingerprint = Get-CanonicalFingerprint $item
                if ($seen.Add($fingerprint)) {
                    $combined += ,$item
                }
            }
            $Base[$key] = $combined
        }
        else {
            $Base[$key] = $Overlay[$key]
        }
    }
}

$resolvedZayaDir = [IO.Path]::GetFullPath($ZayaDir)
$resolvedClaudeDir = [IO.Path]::GetFullPath($ClaudeDir)
$settingsTemplatePath = Join-Path $resolvedZayaDir 'settings\settings.example.json'
if (-not (Test-Path -LiteralPath $settingsTemplatePath -PathType Leaf)) {
    throw "settings template not found: $settingsTemplatePath"
}

New-Item -ItemType Directory -Path $resolvedClaudeDir -Force | Out-Null
$settingsPath = Join-Path $resolvedClaudeDir 'settings.json'
$existingSettings = @{}
if (Test-Path -LiteralPath $settingsPath -PathType Leaf) {
    $existingRaw = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8
    if (-not [string]::IsNullOrWhiteSpace($existingRaw)) {
        $existingSettings = ConvertTo-Hashtable ($existingRaw | ConvertFrom-Json)
    }
}

$portableZayaDir = $resolvedZayaDir.Replace('\', '/')
$removedStopGuards = Remove-RetiredZayaStopGuard -Settings $existingSettings -PortableZayaDir $portableZayaDir -ResolvedZayaDir $resolvedZayaDir
$removedDenyRules = if ($PruneRetiredDenyRules) { Remove-RetiredZayaDenyRules -Settings $existingSettings } else { 0 }
$templateRaw = (Get-Content -LiteralPath $settingsTemplatePath -Raw -Encoding UTF8).Replace('{{ZAYA_DIR}}', $portableZayaDir)
$zayaSettings = ConvertTo-Hashtable ($templateRaw | ConvertFrom-Json)
Merge-Hashtable -Base $existingSettings -Overlay $zayaSettings

# Optional second file: the allow, ask and deny rules and the autoMode sentences that back
# rules/automation.md (push and squash merge without a typed line). It is merged only with
# -Automation, so a default install keeps exactly the deny rules of settings.example.json.
# The allow rules and the deny rules travel together on purpose: doctor.ps1 fails when it
# finds the allow half without the deny half.
$automationMerged = $false
if ($Automation) {
    $automationTemplatePath = Join-Path $resolvedZayaDir 'settings\settings.automation.json'
    if (-not (Test-Path -LiteralPath $automationTemplatePath -PathType Leaf)) {
        throw "automation settings not found: $automationTemplatePath"
    }
    $automationRaw = Get-Content -LiteralPath $automationTemplatePath -Raw -Encoding UTF8
    $automationSettings = ConvertTo-Hashtable ($automationRaw | ConvertFrom-Json)
    Merge-Hashtable -Base $existingSettings -Overlay $automationSettings
    $automationMerged = $true
}

# Sort keys before writing so re-running the installer produces byte-identical output.
$settingsJson = (ConvertTo-CanonicalValue $existingSettings) | ConvertTo-Json -Depth 100
[IO.File]::WriteAllText($settingsPath, $settingsJson + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))

$claudeRulesPath = Join-Path $resolvedClaudeDir 'CLAUDE.md'
$ruleReference = "@$portableZayaDir/rules/global.md"
$existingRules = if (Test-Path -LiteralPath $claudeRulesPath) { Get-Content -LiteralPath $claudeRulesPath -Raw -Encoding UTF8 } else { '' }
if ($existingRules -notmatch [regex]::Escape($ruleReference)) {
    $prefix = if ([string]::IsNullOrWhiteSpace($existingRules)) { '' } else { [Environment]::NewLine }
    [IO.File]::AppendAllText($claudeRulesPath, $prefix + $ruleReference + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
}

# Keep these literals ASCII: Windows PowerShell 5.1 reads this BOM-less script in the legacy code page.
# Codex does not expand @imports, so copy global.md into a marked block of ~/.codex/AGENTS.md.
# Re-running replaces only the block; anything the user wrote outside it is kept.
New-Item -ItemType Directory -Path $CodexDir -Force | Out-Null
$codexRulesPath = Join-Path ([IO.Path]::GetFullPath($CodexDir)) 'AGENTS.md'
# Codex reads only the first non-empty global file and prefers AGENTS.override.md, so write the block there when it is in use.
$codexOverridePath = Join-Path ([IO.Path]::GetFullPath($CodexDir)) 'AGENTS.override.md'
if ((Test-Path -LiteralPath $codexOverridePath) -and -not [string]::IsNullOrWhiteSpace((Get-Content -LiteralPath $codexOverridePath -Raw -Encoding UTF8))) {
    $codexRulesPath = $codexOverridePath
}
$codexBegin = '<!-- zaya:begin (written by install.ps1; edit rules/global.md instead) -->'
$codexEnd = '<!-- zaya:end -->'
$globalRules = (Get-Content -LiteralPath (Join-Path $resolvedZayaDir 'rules\global.md') -Raw -Encoding UTF8).TrimEnd()
$codexBlock = @(
    $codexBegin
    "Files named below without a path (such as ``design.md``) are in ``$portableZayaDir/rules/``; ``README``, ``problems.md`` and ``templates/`` are in ``$portableZayaDir/``. Skills such as ``/zplan``, the reviewer subagent and hooks exist only in Claude Code; skip those parts here."
    ''
    $globalRules
    $codexEnd
) -join "`n"
$existingCodex = if (Test-Path -LiteralPath $codexRulesPath) { Get-Content -LiteralPath $codexRulesPath -Raw -Encoding UTF8 } else { '' }
$codexPattern = '(?s)' + [regex]::Escape($codexBegin) + '.*?' + [regex]::Escape($codexEnd)
if ($existingCodex -match $codexPattern) {
    $newCodex = [regex]::Replace($existingCodex, $codexPattern, { param($m) $codexBlock })
}
elseif ([string]::IsNullOrWhiteSpace($existingCodex)) {
    $newCodex = $codexBlock + "`n"
}
else {
    $newCodex = $existingCodex.TrimEnd() + "`n`n" + $codexBlock + "`n"
}
[IO.File]::WriteAllText($codexRulesPath, $newCodex, [Text.UTF8Encoding]::new($false))

$skillsDir = Join-Path $resolvedClaudeDir 'skills'
New-Item -ItemType Directory -Path $skillsDir -Force | Out-Null
foreach ($skillName in @('ln', 'digest', 'zplan', 'zverify', 'zbrief', 'zvideo', 'zweb', 'zapp', 'zcopy', 'zreply')) {
    # The own skills and the agents live under .claude\ in this repo, so a cloud thread that
    # only clones the repo loads them too. A PC still gets its copies from here.
    $sourceSkill = Join-Path $resolvedZayaDir ".claude\skills\$skillName"
    $targetSkill = Join-Path $skillsDir $skillName
    New-Item -ItemType Directory -Path $targetSkill -Force | Out-Null
    Copy-Item -Path (Join-Path $sourceSkill '*') -Destination $targetSkill -Recurse -Force
}

# Third-party skills kept as downloaded under skills\vendor\<author>\skills\<name>.
# A marker file records that zaya installed the copy, so a same-named skill the user
# made themselves is never overwritten.
$vendorMarker = '.zaya-vendor'
$vendorInstalled = @()
$vendorSkipped = @()
$vendorRoot = Join-Path $resolvedZayaDir 'skills\vendor'
if (Test-Path -LiteralPath $vendorRoot -PathType Container) {
    foreach ($vendorSkill in @(Get-ChildItem -Path (Join-Path $vendorRoot '*\skills\*') -Directory | Sort-Object Name)) {
        $targetSkill = Join-Path $skillsDir $vendorSkill.Name
        if ((Test-Path -LiteralPath $targetSkill) -and -not (Test-Path -LiteralPath (Join-Path $targetSkill $vendorMarker))) {
            $vendorSkipped += $vendorSkill.Name
            continue
        }
        if (Test-Path -LiteralPath $targetSkill) { Remove-Item -LiteralPath $targetSkill -Recurse -Force }
        New-Item -ItemType Directory -Path $targetSkill -Force | Out-Null
        Copy-Item -Path (Join-Path $vendorSkill.FullName '*') -Destination $targetSkill -Recurse -Force
        [IO.File]::WriteAllText((Join-Path $targetSkill $vendorMarker), $vendorSkill.Parent.Parent.Name, [Text.UTF8Encoding]::new($false))
        $vendorInstalled += $vendorSkill.Name
    }
}

$agentsDir = Join-Path $resolvedClaudeDir 'agents'
New-Item -ItemType Directory -Path $agentsDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $resolvedZayaDir '.claude\agents\reviewer.md') -Destination (Join-Path $agentsDir 'reviewer.md') -Force
Copy-Item -LiteralPath (Join-Path $resolvedZayaDir '.claude\agents\marketer.md') -Destination (Join-Path $agentsDir 'marketer.md') -Force
Copy-Item -LiteralPath (Join-Path $resolvedZayaDir '.claude\agents\analyst.md') -Destination (Join-Path $agentsDir 'analyst.md') -Force
# The release agent was retired on 2026-11-30 (archive/agents/release.md). Remove the copy an earlier install left, or it keeps being called.
Remove-Item -LiteralPath (Join-Path $agentsDir 'release.md') -Force -ErrorAction SilentlyContinue
Copy-Item -LiteralPath (Join-Path $resolvedZayaDir '.claude\agents\content.md') -Destination (Join-Path $agentsDir 'content.md') -Force

Move-KnownLegacySkill -SkillsDir $skillsDir -ClaudeDir $resolvedClaudeDir -Name 'verify' -Replacement 'zverify' -KnownHash '86e6b7c9e7a02fde30bde4e4a408df41df51c1d7ee56aa97ea65375879d5166d'
Move-KnownLegacySkill -SkillsDir $skillsDir -ClaudeDir $resolvedClaudeDir -Name 'plan3' -Replacement 'zplan' -KnownHash '58250022ff5bd6616e05be1c1dd5e7e744971af20e6622977b4ef80d7de7f123'

if (-not $SkipGitConfig) {
    $desiredHooksPath = "$portableZayaDir/git-hooks"
    $existingHooksPath = (& git config --global --get core.hooksPath 2>$null | Out-String).Trim().Replace('\', '/')
    if ([string]::IsNullOrWhiteSpace($existingHooksPath) -or $existingHooksPath -eq $desiredHooksPath -or $ForceGitConfig) {
        & git config --global core.hooksPath $desiredHooksPath
        if ($LASTEXITCODE -ne 0) { throw 'git config --global core.hooksPath failed' }
        $gitConfigResult = "[PASS] git core.hooksPath: $desiredHooksPath"
    }
    else {
        $gitConfigResult = "[SKIP] existing git core.hooksPath preserved: $existingHooksPath"
    }
}

Write-Output "[PASS] settings merged: $settingsPath"
if ($automationMerged) {
    Write-Output '[PASS] automation settings merged (rules/automation.md section 4)'
}
if ($removedStopGuards -gt 0) {
    Write-Output "[MIGRATED] removed $removedStopGuards retired zaya Stop guard hook(s)"
}
if ($removedDenyRules -gt 0) {
    Write-Output "[MIGRATED] removed $removedDenyRules retired zaya deny rule(s)"
}
Write-Output "[PASS] global rule registered: $claudeRulesPath"
Write-Output "[PASS] global rule copied for Codex: $codexRulesPath"
Write-Output "[PASS] skills copied: ln digest zplan zverify zbrief zvideo zweb zapp zcopy zreply"
Write-Output "[PASS] vendor skills copied: $($vendorInstalled.Count)"
foreach ($skippedName in $vendorSkipped) {
    Write-Output "[SKIP] vendor skill $skippedName : a skill with this name already exists and is not from zaya"
}
Write-Output "[PASS] agents copied (reviewer marketer analyst content): $agentsDir"
if ($SkipGitConfig) {
    Write-Output '[SKIP] git core.hooksPath'
}
else {
    Write-Output $gitConfigResult
}
