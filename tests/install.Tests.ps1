[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ("zaya-install-" + [guid]::NewGuid().ToString('N'))
$claudeDir = Join-Path $testRoot '.claude'
New-Item -ItemType Directory -Path $claudeDir -Force | Out-Null
$legacyVerifyDir = Join-Path $claudeDir 'skills\verify'
New-Item -ItemType Directory -Path $legacyVerifyDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures\legacy-verify\SKILL.md') -Destination (Join-Path $legacyVerifyDir 'SKILL.md')
$existingSettings = @{
    theme = 'dark'
    tui = 'fullscreen'
    permissions = @{ allow = @('Bash(custom:*)') }
    hooks = @{
        SessionStart = @(@{ matcher = 'custom'; hooks = @(@{ type = 'command'; command = 'echo existing' }) })
        PreToolUse = @(@{ matcher = 'Bash'; hooks = @(@{ type = 'command'; command = 'echo existing' }) })
    }
} | ConvertTo-Json -Depth 20 -Compress
[IO.File]::WriteAllText((Join-Path $claudeDir 'settings.json'), $existingSettings, [Text.UTF8Encoding]::new($false))

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw "FAIL: $Message" }
    Write-Output "[PASS] $Message"
}

try {
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $claudeDir -SkipGitConfig
    if (-not $?) { throw 'install.ps1 failed' }

    $settings = Get-Content -LiteralPath (Join-Path $claudeDir 'settings.json') -Raw | ConvertFrom-Json
    Assert-True ($settings.theme -eq 'dark' -and $settings.tui -eq 'fullscreen') 'preserves existing settings'
    Assert-True ($settings.permissions.allow -contains 'Bash(custom:*)') 'preserves existing permission'
    Assert-True ($settings.hooks.PreToolUse.Count -eq 1) 'preserves existing hook event'
    Assert-True ($settings.env.ZAYA_DIR -eq $repoRoot.Replace('\', '/')) 'sets normalized ZAYA_DIR'
    Assert-True ($settings.hooks.SessionStart -is [array] -and $settings.hooks.SessionStart.Count -eq 2) 'merges existing and zaya SessionStart arrays'
    Assert-True ($settings.hooks.SessionStart[1].hooks -is [array] -and $settings.hooks.SessionStart[1].hooks.Count -eq 1) 'preserves nested SessionStart hooks array'
    Assert-True ($settings.hooks.Stop -is [array] -and $settings.hooks.Stop.Count -eq 1) 'registers Stop as an array'
    Assert-True ($settings.hooks.Stop[0].hooks -is [array] -and $settings.hooks.Stop[0].hooks.Count -eq 1) 'preserves nested Stop hooks array'
    foreach ($skillName in @('ln', 'digest', 'plan3', 'zverify')) {
        Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir "skills\$skillName\SKILL.md")) "copies skill $skillName"
    }
    Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir 'agents\reviewer.md')) 'copies reviewer'
    Assert-True (-not (Test-Path -LiteralPath $legacyVerifyDir)) 'removes known legacy verify from active skills'
    Assert-True (@(Get-ChildItem -LiteralPath (Join-Path $claudeDir 'zaya-backups') -Directory).Count -eq 1) 'backs up known legacy verify'

    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $claudeDir -SkipGitConfig | Out-Null
    if (-not $?) { throw 'second install.ps1 run failed' }
    $settingsAfterSecondRun = Get-Content -LiteralPath (Join-Path $claudeDir 'settings.json') -Raw | ConvertFrom-Json
    Assert-True ($settingsAfterSecondRun.hooks.SessionStart.Count -eq 2) 'does not duplicate SessionStart on rerun'
    Assert-True (@($settingsAfterSecondRun.permissions.allow | Where-Object { $_ -eq 'Bash(custom:*)' }).Count -eq 1) 'does not duplicate permissions on rerun'

    # Dedupe must be case-sensitive. A plain @{} hashtable has case-insensitive keys, which
    # silently dropped "Bash(rm -Rf:*)" as a duplicate of "Bash(rm -rf:*)".
    $templateDeny = @(((Get-Content -LiteralPath (Join-Path $repoRoot 'settings\settings.example.json') -Raw | ConvertFrom-Json).permissions.deny))
    $mergedDeny = @($settingsAfterSecondRun.permissions.deny)
    foreach ($denyRule in $templateDeny) {
        Assert-True (@($mergedDeny | Where-Object { $_ -ceq $denyRule }).Count -eq 1) "keeps deny rule verbatim: $denyRule"
    }

    $previousGitConfigGlobal = $env:GIT_CONFIG_GLOBAL
    $isolatedGitConfig = Join-Path $testRoot 'gitconfig'
    $env:GIT_CONFIG_GLOBAL = $isolatedGitConfig
    & git config --global core.hooksPath 'C:/existing/company-hooks'
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $claudeDir | Out-Null
    Assert-True ((& git config --global --get core.hooksPath) -eq 'C:/existing/company-hooks') 'preserves an existing global hooksPath by default'
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $claudeDir -ForceGitConfig | Out-Null
    Assert-True ((& git config --global --get core.hooksPath) -eq ($repoRoot.Replace('\', '/') + '/git-hooks')) 'overrides global hooksPath only with ForceGitConfig'
    $env:GIT_CONFIG_GLOBAL = $previousGitConfigGlobal

    $customClaudeDir = Join-Path $testRoot 'custom-claude'
    $customVerifyDir = Join-Path $customClaudeDir 'skills\verify'
    New-Item -ItemType Directory -Path $customVerifyDir -Force | Out-Null
    $customVerifyContent = "---`nname: verify`ndescription: custom user skill`n---`n# Custom verify"
    [IO.File]::WriteAllText((Join-Path $customVerifyDir 'SKILL.md'), $customVerifyContent, [Text.UTF8Encoding]::new($false))
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $customClaudeDir -SkipGitConfig 3>$null | Out-Null
    Assert-True ((Get-Content -LiteralPath (Join-Path $customVerifyDir 'SKILL.md') -Raw) -eq $customVerifyContent) 'preserves an unknown custom verify skill'

    $augmentedClaudeDir = Join-Path $testRoot 'augmented-claude'
    $augmentedVerifyDir = Join-Path $augmentedClaudeDir 'skills\verify'
    New-Item -ItemType Directory -Path $augmentedVerifyDir -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures\legacy-verify\SKILL.md') -Destination (Join-Path $augmentedVerifyDir 'SKILL.md')
    [IO.File]::WriteAllText((Join-Path $augmentedVerifyDir 'custom-user-note.txt'), 'user customization', [Text.UTF8Encoding]::new($false))
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $augmentedClaudeDir -SkipGitConfig 3>$null | Out-Null
    Assert-True (Test-Path -LiteralPath (Join-Path $augmentedVerifyDir 'custom-user-note.txt')) 'preserves legacy verify when the user added another file'

    & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $claudeDir -SkipAuth -SkipGitConfig
    if ($LASTEXITCODE -ne 0) { throw "doctor.ps1 exited with $LASTEXITCODE" }
}
finally {
    if (Get-Variable previousGitConfigGlobal -ErrorAction SilentlyContinue) {
        $env:GIT_CONFIG_GLOBAL = $previousGitConfigGlobal
    }
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
    if ($resolvedTestRoot.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolvedTestRoot)) {
        Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
    }
}
