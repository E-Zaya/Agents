[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
# install.ps1 writes Codex rules to CODEX_HOME when set; clear it so tests write only under their temp dir.
$originalCodexHome = $env:CODEX_HOME
Remove-Item Env:CODEX_HOME -ErrorAction SilentlyContinue
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ("zaya-install-" + [guid]::NewGuid().ToString('N'))
$claudeDir = Join-Path $testRoot '.claude'
New-Item -ItemType Directory -Path $claudeDir -Force | Out-Null
$legacyVerifyDir = Join-Path $claudeDir 'skills\verify'
New-Item -ItemType Directory -Path $legacyVerifyDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures\legacy-verify\SKILL.md') -Destination (Join-Path $legacyVerifyDir 'SKILL.md')
$legacyPlan3Dir = Join-Path $claudeDir 'skills\plan3'
New-Item -ItemType Directory -Path $legacyPlan3Dir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures\legacy-plan3\SKILL.md') -Destination (Join-Path $legacyPlan3Dir 'SKILL.md')
# A user-made skill that shares a name with a vendor skill must survive install.
$userAnimateDir = Join-Path $claudeDir 'skills\animate'
New-Item -ItemType Directory -Path $userAnimateDir -Force | Out-Null
[IO.File]::WriteAllText((Join-Path $userAnimateDir 'SKILL.md'), "# my own animate`n", [Text.UTF8Encoding]::new($false))
$existingSettings = @{
    theme = 'dark'
    tui = 'fullscreen'
    permissions = @{ allow = @('Bash(custom:*)') }
    hooks = @{
        SessionStart = @(@{ matcher = 'custom'; hooks = @(@{ type = 'command'; command = 'echo existing' }) })
        PreToolUse = @(@{ matcher = 'Bash'; hooks = @(@{ type = 'command'; command = 'echo existing' }) })
        Stop = @(
            @{ hooks = @(
                @{ type = 'command'; command = 'echo user-owned-stop' }
                @{ type = 'command'; command = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$ZAYA_DIR/hooks/stop-guard.ps1"' }
            ) }
        )
    }
} | ConvertTo-Json -Depth 20 -Compress
[IO.File]::WriteAllText((Join-Path $claudeDir 'settings.json'), $existingSettings, [Text.UTF8Encoding]::new($false))
$codexDir = Join-Path $testRoot '.codex'
New-Item -ItemType Directory -Path $codexDir -Force | Out-Null
[IO.File]::WriteAllText((Join-Path $codexDir 'AGENTS.md'), "# my own codex rule`n", [Text.UTF8Encoding]::new($false))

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
    Assert-True ($settings.hooks.PreToolUse.Count -eq 2 -and $settings.hooks.PreToolUse[0].hooks[0].command -eq 'echo existing') 'preserves existing PreToolUse hook and adds the zaya guard'
    Assert-True ($settings.hooks.PreToolUse[1].hooks[0].command -match 'hooks/pre-tool-guard\.sh') 'registers the zaya PreToolUse guard'
    Assert-True ($settings.env.ZAYA_DIR -eq $repoRoot.Replace('\', '/')) 'sets normalized ZAYA_DIR'
    Assert-True ($settings.hooks.SessionStart -is [array] -and $settings.hooks.SessionStart.Count -eq 2) 'merges existing and zaya SessionStart arrays'
    Assert-True ($settings.hooks.SessionStart[1].hooks -is [array] -and $settings.hooks.SessionStart[1].hooks.Count -eq 1) 'preserves nested SessionStart hooks array'
    # The LN Stop guard was removed in the 2026-09-04 simplification. The template must not
    # reintroduce it. The installer must remove only the retired zaya guard while preserving
    # the user's own Stop hook in the same group.
    $settingsRawAfterInstall = Get-Content -LiteralPath (Join-Path $claudeDir 'settings.json') -Raw
    Assert-True ($settingsRawAfterInstall -notmatch 'stop-guard') 'does not register a zaya Stop guard'
    Assert-True (@($settings.hooks.Stop).Count -eq 1) 'keeps the user Stop hook and adds none'
    Assert-True ($settings.hooks.Stop[0].hooks[0].command -eq 'echo user-owned-stop') 'leaves the user Stop hook untouched'
    foreach ($skillName in @('ln', 'digest', 'zplan', 'zverify', 'zbrief', 'zvideo', 'zweb', 'zapp', 'zcopy', 'zreply')) {
        Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir "skills\$skillName\SKILL.md")) "copies skill $skillName"
    }
    Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir 'skills\emil-design-eng\SKILL.md')) 'copies vendor skill emil-design-eng'
    Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir 'skills\emil-design-eng\.zaya-vendor')) 'marks vendor skill as installed by zaya'
    Assert-True ((Get-Content -LiteralPath (Join-Path $userAnimateDir 'SKILL.md') -Raw) -match 'my own animate') 'keeps a same-named user skill instead of the vendor one'
    Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir 'agents\reviewer.md')) 'copies reviewer'
    Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir 'agents\marketer.md')) 'copies marketer'
    Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir 'agents\analyst.md')) 'copies analyst'
    Assert-True (-not (Test-Path -LiteralPath (Join-Path $claudeDir 'agents\release.md'))) 'does not install the retired release agent'
    Assert-True (Test-Path -LiteralPath (Join-Path $claudeDir 'agents\content.md')) 'copies content'
    # A cloud thread never runs install.ps1. It loads only what a clone holds: the root CLAUDE.md
    # and the skills and agents under .claude\. If one of them moves, the rules stop reaching
    # that thread without any error, so the layout is pinned here.
    $repoClaudeMd = Get-Content -LiteralPath (Join-Path $repoRoot 'CLAUDE.md') -Raw
    Assert-True ($repoClaudeMd -match '(?m)^@rules/global\.md\s*$') 'repo CLAUDE.md imports rules/global.md for a thread that only clones the repo'
    foreach ($skillName in @('ln', 'digest', 'zplan', 'zverify', 'zbrief', 'zvideo', 'zweb', 'zapp', 'zcopy', 'zreply')) {
        $repoSkill = Get-Content -LiteralPath (Join-Path $repoRoot ".claude\skills\$skillName\SKILL.md") -Raw
        Assert-True ($repoSkill -match "(?m)^name:\s*$skillName\s*$") "repo keeps skill $skillName under .claude/skills"
        Assert-True (-not (Test-Path -LiteralPath (Join-Path $repoRoot "skills\$skillName"))) "repo has no second copy of skill $skillName at the old place"
    }
    foreach ($agentName in @('reviewer', 'marketer', 'analyst', 'content')) {
        $repoAgent = Get-Content -LiteralPath (Join-Path $repoRoot ".claude\agents\$agentName.md") -Raw
        Assert-True ($repoAgent -match "(?m)^name:\s*$agentName\s*$") "repo keeps agent $agentName under .claude/agents"
    }
    Assert-True (-not (Test-Path -LiteralPath (Join-Path $repoRoot 'agents'))) 'repo has no second agents folder at the old place'
    Assert-True (-not (Test-Path -LiteralPath $legacyVerifyDir)) 'removes known legacy verify from active skills'
    Assert-True (-not (Test-Path -LiteralPath $legacyPlan3Dir)) 'removes known legacy plan3 from active skills'
    $backupNames = @((Get-ChildItem -LiteralPath (Join-Path $claudeDir 'zaya-backups') -Directory).Name)
    Assert-True (@($backupNames | Where-Object { $_ -like 'verify-*' }).Count -eq 1) 'backs up known legacy verify'
    Assert-True (@($backupNames | Where-Object { $_ -like 'plan3-*' }).Count -eq 1) 'backs up known legacy plan3'

    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $claudeDir -SkipGitConfig | Out-Null
    if (-not $?) { throw 'second install.ps1 run failed' }
    $settingsAfterSecondRun = Get-Content -LiteralPath (Join-Path $claudeDir 'settings.json') -Raw | ConvertFrom-Json
    Assert-True ($settingsAfterSecondRun.hooks.SessionStart.Count -eq 2) 'does not duplicate SessionStart on rerun'
    Assert-True ($settingsAfterSecondRun.hooks.PreToolUse.Count -eq 2) 'does not duplicate PreToolUse on rerun'
    $codexRules = Get-Content -LiteralPath (Join-Path $codexDir 'AGENTS.md') -Raw -Encoding UTF8
    Assert-True ($codexRules -match '# my own codex rule') 'keeps the user''s own Codex AGENTS.md content'
    Assert-True ([regex]::Matches($codexRules, 'zaya:begin').Count -eq 1) 'writes the Codex rules block once across reruns'
    Assert-True ($codexRules.Contains('## 0. ')) 'copies global.md into the Codex rules block'
    Assert-True ($codexRules.Contains("$($repoRoot.Replace('\', '/'))/rules/")) 'tells Codex where the referenced rule files are'
    $installBytes = [IO.File]::ReadAllBytes((Join-Path $repoRoot 'install.ps1'))
    Assert-True (@($installBytes | Where-Object { $_ -gt 127 }).Count -eq 0) 'install.ps1 is ASCII-only, so Windows PowerShell 5.1 reads its literals as written'
    $codexHomeDir = Join-Path $testRoot 'codex-home'
    $env:CODEX_HOME = $codexHomeDir
    try {
        & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir (Join-Path $testRoot 'codex-home-claude') -SkipGitConfig | Out-Null
    }
    finally {
        Remove-Item Env:CODEX_HOME -ErrorAction SilentlyContinue
    }
    Assert-True (Test-Path -LiteralPath (Join-Path $codexHomeDir 'AGENTS.md')) 'writes Codex rules to CODEX_HOME when it is set'
    $overrideDir = Join-Path $testRoot 'override-codex'
    New-Item -ItemType Directory -Path $overrideDir -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $overrideDir 'AGENTS.override.md'), "# override`n", [Text.UTF8Encoding]::new($false))
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir (Join-Path $testRoot 'override-claude') -CodexDir $overrideDir -SkipGitConfig | Out-Null
    $overrideRules = Get-Content -LiteralPath (Join-Path $overrideDir 'AGENTS.override.md') -Raw -Encoding UTF8
    Assert-True ($overrideRules -match '# override' -and $overrideRules -match 'zaya:begin') 'writes Codex rules into a non-empty AGENTS.override.md, which Codex reads instead'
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

    $customPlanClaudeDir = Join-Path $testRoot 'custom-plan-claude'
    $customPlan3Dir = Join-Path $customPlanClaudeDir 'skills\plan3'
    New-Item -ItemType Directory -Path $customPlan3Dir -Force | Out-Null
    $customPlan3Content = "---`nname: plan3`ndescription: custom user skill`n---`n# Custom plan3"
    [IO.File]::WriteAllText((Join-Path $customPlan3Dir 'SKILL.md'), $customPlan3Content, [Text.UTF8Encoding]::new($false))
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $customPlanClaudeDir -SkipGitConfig 3>$null | Out-Null
    Assert-True ((Get-Content -LiteralPath (Join-Path $customPlan3Dir 'SKILL.md') -Raw) -eq $customPlan3Content) 'preserves an unknown custom plan3 skill'

    $augmentedClaudeDir = Join-Path $testRoot 'augmented-claude'
    $augmentedVerifyDir = Join-Path $augmentedClaudeDir 'skills\verify'
    New-Item -ItemType Directory -Path $augmentedVerifyDir -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures\legacy-verify\SKILL.md') -Destination (Join-Path $augmentedVerifyDir 'SKILL.md')
    [IO.File]::WriteAllText((Join-Path $augmentedVerifyDir 'custom-user-note.txt'), 'user customization', [Text.UTF8Encoding]::new($false))
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $augmentedClaudeDir -SkipGitConfig 3>$null | Out-Null
    Assert-True (Test-Path -LiteralPath (Join-Path $augmentedVerifyDir 'custom-user-note.txt')) 'preserves legacy verify when the user added another file'

    # Existing deny rules are user configuration, so pruning is explicit. With the switch, remove
    # only the seven retired zaya strings and preserve unrelated custom rules.
    $pruneClaudeDir = Join-Path $testRoot 'prune-deny-claude'
    New-Item -ItemType Directory -Path $pruneClaudeDir -Force | Out-Null
    $retiredDenyRules = @(
        'Bash(rm -fR:*)', 'Bash(rm -r -f:*)', 'Bash(rm -f -r:*)', 'Bash(rm -R -f:*)',
        'Bash(rm -f -R:*)', 'Bash(rm --recursive:*)', 'Bash(rm --force:*)'
    )
    $pruneSettings = @{ permissions = @{ deny = @('Bash(custom-deny:*)') + $retiredDenyRules } } | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText((Join-Path $pruneClaudeDir 'settings.json'), $pruneSettings, [Text.UTF8Encoding]::new($false))
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $pruneClaudeDir -SkipGitConfig 3>$null | Out-Null
    $beforePrune = Get-Content -LiteralPath (Join-Path $pruneClaudeDir 'settings.json') -Raw | ConvertFrom-Json
    Assert-True (@($beforePrune.permissions.deny | Where-Object { $retiredDenyRules -ccontains $_ }).Count -eq 7) 'keeps retired deny rules unless pruning is explicit'
    $pruneOutput = & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $pruneClaudeDir -SkipGitConfig -PruneRetiredDenyRules 3>$null | Out-String
    $afterPrune = Get-Content -LiteralPath (Join-Path $pruneClaudeDir 'settings.json') -Raw | ConvertFrom-Json
    Assert-True ($pruneOutput -match 'removed 7 retired zaya deny rule') 'reports seven pruned zaya deny rules'
    Assert-True (@($afterPrune.permissions.deny | Where-Object { $retiredDenyRules -ccontains $_ }).Count -eq 0) 'prunes the seven retired zaya deny rules'
    Assert-True ($afterPrune.permissions.deny -contains 'Bash(custom-deny:*)') 'preserves a custom deny rule while pruning'
    Assert-True (@($afterPrune.permissions.deny).Count -eq 13) 'leaves twelve template deny rules plus one custom rule'

    # Automation settings (rules/automation.md section 4) live in settings.automation.json and are
    # merged only with -Automation. A default install must not gain a single one of its rules.
    $automationTemplate = Get-Content -LiteralPath (Join-Path $repoRoot 'settings\settings.automation.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $automationAllow = @($automationTemplate.permissions.allow)
    $automationAsk = @($automationTemplate.permissions.ask)
    $automationDeny = @($automationTemplate.permissions.deny)
    Assert-True ($automationAllow.Count -ge 1 -and $automationAsk.Count -ge 1 -and $automationDeny.Count -ge 1) 'automation template has allow, ask and deny rules'
    Assert-True (@($automationDeny | Where-Object { $_ -like 'Bash(*' }).Count -eq @($automationDeny | Where-Object { $_ -like 'PowerShell(*' }).Count) 'every automation deny rule exists in Bash and PowerShell form'
    Assert-True (@($automationTemplate.autoMode.soft_deny | Where-Object { $_ -match '(?i)migration' -and $_ -notmatch '(?i)already-applied' }).Count -eq 0) 'the soft_deny sentence names migrations only as edits to applied ones'
    $defaultAllow = @($settingsAfterSecondRun.permissions.allow)
    $defaultDeny = @($settingsAfterSecondRun.permissions.deny)
    Assert-True (@($automationAllow | Where-Object { $defaultAllow -ccontains $_ }).Count -eq 0) 'a default install adds no automation allow rule'
    Assert-True (@($automationDeny | Where-Object { $defaultDeny -ccontains $_ }).Count -eq 0) 'a default install adds no automation deny rule'
    Assert-True ($null -eq $settingsAfterSecondRun.autoMode) 'a default install adds no autoMode block'

    $automationClaudeDir = Join-Path $testRoot 'automation-claude'
    New-Item -ItemType Directory -Path $automationClaudeDir -Force | Out-Null
    $automationExisting = @{
        permissions = @{ allow = @('Bash(custom:*)'); deny = @('Bash(custom-deny:*)') }
        autoMode = @{ allow = @('$defaults', 'A sentence the user wrote.') }
    } | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText((Join-Path $automationClaudeDir 'settings.json'), $automationExisting, [Text.UTF8Encoding]::new($false))
    $automationOutput = & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $automationClaudeDir -SkipGitConfig -Automation | Out-String
    Assert-True ($automationOutput -match 'automation settings merged') 'install -Automation reports the merge'
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $automationClaudeDir -SkipGitConfig -Automation | Out-Null
    $automationSettingsRaw = Get-Content -LiteralPath (Join-Path $automationClaudeDir 'settings.json') -Raw -Encoding UTF8
    $automationInstalled = $automationSettingsRaw | ConvertFrom-Json
    foreach ($rule in $automationAllow) {
        Assert-True (@($automationInstalled.permissions.allow | Where-Object { $_ -ceq $rule }).Count -eq 1) "install -Automation adds allow rule once: $rule"
    }
    foreach ($rule in $automationAsk) {
        Assert-True (@($automationInstalled.permissions.ask | Where-Object { $_ -ceq $rule }).Count -eq 1) "install -Automation adds ask rule once: $rule"
    }
    foreach ($rule in $automationDeny) {
        Assert-True (@($automationInstalled.permissions.deny | Where-Object { $_ -ceq $rule }).Count -eq 1) "install -Automation adds deny rule once: $rule"
    }
    Assert-True (@($automationInstalled.permissions.deny).Count -eq (12 + 1 + $automationDeny.Count)) 'install -Automation leaves twelve template deny rules, the custom one and the automation ones'
    Assert-True ($automationInstalled.permissions.allow -contains 'Bash(custom:*)') 'install -Automation keeps the user allow rule'
    Assert-True (@($automationInstalled.autoMode.allow | Where-Object { $_ -ceq '$defaults' }).Count -eq 1) 'install -Automation keeps one $defaults entry in autoMode.allow'
    Assert-True ($automationInstalled.autoMode.allow -contains 'A sentence the user wrote.') 'install -Automation keeps the user autoMode sentence'
    foreach ($sentence in @($automationTemplate.autoMode.allow) + @($automationTemplate.autoMode.soft_deny)) {
        $inAllow = @($automationInstalled.autoMode.allow | Where-Object { $_ -ceq $sentence }).Count
        $inSoftDeny = @($automationInstalled.autoMode.soft_deny | Where-Object { $_ -ceq $sentence }).Count
        Assert-True (($inAllow + $inSoftDeny) -ge 1) ("install -Automation writes the autoMode sentence unchanged: " + $sentence.Substring(0, [Math]::Min(40, $sentence.Length)))
    }
    Assert-True (@($automationInstalled.autoMode.allow | Where-Object { $_ -like '*relay folder*remote head equals the head of the bundle*' }).Count -eq 1) 'install -Automation writes the relay cleanup sentence once'
    $automationDoctor = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $automationClaudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
    Assert-True ($automationDoctor -match '\[PASS\] automation settings complete') 'doctor passes a complete automation install'

    # The dangerous half-state: the allow rules without the deny rules. doctor must fail and name a missing rule.
    $halfClaudeDir = Join-Path $testRoot 'automation-half-claude'
    New-Item -ItemType Directory -Path $halfClaudeDir -Force | Out-Null
    & (Join-Path $repoRoot 'install.ps1') -ZayaDir $repoRoot -ClaudeDir $halfClaudeDir -SkipGitConfig -Automation | Out-Null
    $halfSettings = Get-Content -LiteralPath (Join-Path $halfClaudeDir 'settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $halfSettings.permissions.deny = @($halfSettings.permissions.deny | Where-Object { $automationDeny -cnotcontains $_ })
    [IO.File]::WriteAllText((Join-Path $halfClaudeDir 'settings.json'), ($halfSettings | ConvertTo-Json -Depth 100), [Text.UTF8Encoding]::new($false))
    $halfDoctor = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $halfClaudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
    Assert-True ($LASTEXITCODE -ne 0) 'doctor fails when automation allow rules are present without the deny rules'
    Assert-True ($halfDoctor -match 'only partly installed') 'doctor says the automation settings are partly installed'
    Assert-True ($halfDoctor.Contains('deny Bash(git push *--force*)')) 'doctor names a missing automation deny rule'

    $defaultDoctor = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $claudeDir -SkipAuth -SkipGitConfig | Out-String
    if ($LASTEXITCODE -ne 0) { throw "doctor.ps1 exited with $LASTEXITCODE" }
    Write-Output $defaultDoctor
    Assert-True ($defaultDoctor -match '\[SKIP\] automation settings not installed') 'doctor skips the automation check on a default install'

    # doctor must still FAIL on a dangling hook when install has not migrated that settings file.
    # Otherwise a missing script is called on every turn while doctor reports fail=0.
    $danglingClaudeDir = Join-Path $testRoot 'dangling-claude'
    New-Item -ItemType Directory -Path $danglingClaudeDir -Force | Out-Null
    $danglingSettings = @{
        env = @{ ZAYA_DIR = $repoRoot.Replace('\', '/') }
        hooks = @{
            Stop = @(@{ hooks = @(@{ type = 'command'; command = 'powershell.exe -File "$ZAYA_DIR/hooks/stop-guard.ps1"' }) })
        }
    } | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText((Join-Path $danglingClaudeDir 'settings.json'), $danglingSettings, [Text.UTF8Encoding]::new($false))
    $danglingOutput = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $danglingClaudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
    Assert-True ($LASTEXITCODE -ne 0) 'doctor fails when a hook points at a missing script'
    Assert-True ($danglingOutput -match 'hook points at a missing script') 'doctor names the dangling hook'
    Assert-True ($danglingOutput -match 'stop-guard\.ps1') 'doctor reports which script is missing'

    # Positive control: the same shape pointing at a script that exists must NOT be flagged,
    # otherwise the assertions above would pass on a check that always fails.
    $liveHookSettings = @{
        env = @{ ZAYA_DIR = $repoRoot.Replace('\', '/') }
        hooks = @{
            SessionStart = @(@{ hooks = @(@{ type = 'command'; command = '"$ZAYA_DIR"/hooks/session-start.sh' }) })
        }
    } | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText((Join-Path $danglingClaudeDir 'settings.json'), $liveHookSettings, [Text.UTF8Encoding]::new($false))
    $liveOutput = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $danglingClaudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
    Assert-True ($liveOutput -notmatch '\[FAIL\] hook points at a missing script') 'doctor does not flag a hook whose script exists'
    Assert-True ($liveOutput -match '\[PASS\] no hook points at a missing script') 'doctor reports the hook check passed'

    # Not checked is not the same as passed: with no settings at all the check must SKIP, not PASS.
    $emptyClaudeDir = Join-Path $testRoot 'empty-claude'
    New-Item -ItemType Directory -Path $emptyClaudeDir -Force | Out-Null
    $emptyOutput = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $emptyClaudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
    Assert-True ($emptyOutput -notmatch '\[PASS\] no hook points at a missing script') 'doctor does not claim the hook check passed when settings are unreadable'
    Assert-True ($emptyOutput -match 'hook targets \(settings were missing or unreadable\)') 'doctor skips the hook check when settings are unreadable'

    # Retired skills are copied by nobody but deleted by nobody either. doctor must name them.
    $retiredClaudeDir = Join-Path $testRoot 'retired-claude'
    foreach ($retiredName in @('verify', 'plan3')) {
        $retiredDir = Join-Path $retiredClaudeDir "skills\$retiredName"
        New-Item -ItemType Directory -Path $retiredDir -Force | Out-Null
        [IO.File]::WriteAllText((Join-Path $retiredDir 'SKILL.md'), "---`nname: $retiredName`n---", [Text.UTF8Encoding]::new($false))
    }
    $retiredOutput = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $retiredClaudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
    Assert-True ($retiredOutput -match 'retired zaya skill still installed') 'doctor fails on a retired skill left behind'
    Assert-True ($retiredOutput -match 'plan3') 'doctor names the retired plan3 skill'
    # Match the distinctive message, not the bare word: "verify" also appears inside "zverify".
    Assert-True ($retiredOutput -match 'verify \(renamed to /zverify') 'doctor names the retired verify skill (not zverify)'
    Assert-True ($retiredOutput -match 'plan3 \(renamed to /zplan') 'doctor names the retired plan3 skill with its reason'

    # A hook that clearly targets ZAYA_DIR but cannot be resolved (e.g. $env:ZAYA_DIR) must not be
    # counted as passing. Unresolved is not verified.
    $opaqueClaudeDir = Join-Path $testRoot 'opaque-claude'
    New-Item -ItemType Directory -Path $opaqueClaudeDir -Force | Out-Null
    $opaqueSettings = @{
        env = @{ ZAYA_DIR = $repoRoot.Replace('\', '/') }
        hooks = @{
            Stop = @(@{ hooks = @(@{ type = 'command'; command = 'pwsh -File $env:ZAYA_DIR/hooks/whatever.ps1' }) })
        }
    } | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText((Join-Path $opaqueClaudeDir 'settings.json'), $opaqueSettings, [Text.UTF8Encoding]::new($false))
    $opaqueOutput = & (Join-Path $repoRoot 'doctor.ps1') -ZayaDir $repoRoot -ClaudeDir $opaqueClaudeDir -SkipAuth -SkipGitConfig 2>&1 | Out-String
    Assert-True ($opaqueOutput -notmatch '\[PASS\] no hook points at a missing script') 'doctor does not pass a hook reference it could not resolve'
    Assert-True ($opaqueOutput -match 'hook targets could not be resolved') 'doctor skips the hook it could not resolve'
    Assert-True ($danglingOutput -match 'no retired zaya skill left behind') 'doctor passes the retired-skill check when none are present'
}
finally {
    $env:CODEX_HOME = $originalCodexHome
    if (Get-Variable previousGitConfigGlobal -ErrorAction SilentlyContinue) {
        $env:GIT_CONFIG_GLOBAL = $previousGitConfigGlobal
    }
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
    if ($resolvedTestRoot.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolvedTestRoot)) {
        Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
    }
}
