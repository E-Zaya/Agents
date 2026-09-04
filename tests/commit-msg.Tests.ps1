[CmdletBinding()]
param()

# Regression test for git-hooks/commit-msg.
# The first version only matched three fixed forms; "Co-Authored-By: Anthropic",
# "Signed-off-by: Claude Code", "Assisted-by: Claude" and "Generated with Cowork" all survived.
# It must also NOT eat legitimate human trailers.
#
# Keep this file ASCII-only so Windows PowerShell 5 can parse it without a BOM.

$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$hooksPath = (Join-Path $repoRoot 'git-hooks').Replace('\', '/')
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ("zaya-commitmsg-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot -Force | Out-Null

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw "FAIL: $Message" }
    Write-Output "[PASS] $Message"
}

# Lines the hook must remove.
$mustStrip = @(
    'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>',
    'Co-authored-by: Claude Code <noreply@anthropic.com>',
    'Co-Authored-By: Anthropic <noreply@anthropic.com>',
    'Signed-off-by: Claude Code <noreply@anthropic.com>',
    'Assisted-by: Claude',
    'Claude-Session: abc123',
    'Generated with Claude Code',
    'Co-authored-by: GPT-5 <noreply@openai.com>',
    'Authored-by: Cursor',
    'Reviewed-by: Claude <noreply@anthropic.com>',
    'Tested-by: Claude Code <noreply@anthropic.com>',
    'On-behalf-of: Claude'
)

# Lines the hook must keep. Human trailers are the point: a real DCO sign-off or a real
# co-author must survive, otherwise the hook is worse than the problem.
# The vendor-domain cases are the ones that actually broke: matching the vendor anywhere in
# the line deleted the sign-off of a real person whose employer is the vendor.
$mustKeep = @(
    'Signed-off-by: Zaya <zaya@example.com>',
    'Co-authored-by: Alice Smith <alice@example.com>',
    'Reviewed-by: Bob <bob@example.com>',
    'Refs: #123',
    'Signed-off-by: Bob Jones <bob@anthropic.com>',
    'Co-authored-by: Ada Lovelace <ada@openai.com>',
    'Reviewed-by: Carol <carol@cursor.com>',
    'This line mentions claude in prose and must survive.',
    'Rewrote the parser that was generated with copilot last year.'
)

try {
    Set-Location $testRoot
    & git init -q 2>&1 | Out-Null
    & git config core.hooksPath $hooksPath
    & git config user.name 'Test'
    & git config user.email 'test@example.com'

    $index = 0
    foreach ($line in $mustStrip) {
        $index++
        Set-Content -LiteralPath (Join-Path $testRoot "s$index.txt") -Value 'x' -Encoding ASCII
        & git add "s$index.txt" 2>&1 | Out-Null
        $msgPath = Join-Path $testRoot "s$index.msg"
        [IO.File]::WriteAllText($msgPath, "chore: strip case $index`n`nBody must survive.`n`n$line`n", [Text.UTF8Encoding]::new($false))
        & git commit -q -F $msgPath 2>&1 | Out-Null
        $after = (& git log -1 --pretty=%B | Out-String)
        Assert-True ($after -notmatch [regex]::Escape($line)) "strips: $line"
        Assert-True ($after -match 'Body must survive\.') "keeps the body while stripping case $index"
    }

    $index = 0
    foreach ($line in $mustKeep) {
        $index++
        Set-Content -LiteralPath (Join-Path $testRoot "k$index.txt") -Value 'x' -Encoding ASCII
        & git add "k$index.txt" 2>&1 | Out-Null
        $msgPath = Join-Path $testRoot "k$index.msg"
        [IO.File]::WriteAllText($msgPath, "chore: keep case $index`n`n$line`n", [Text.UTF8Encoding]::new($false))
        & git commit -q -F $msgPath 2>&1 | Out-Null
        $after = (& git log -1 --pretty=%B | Out-String)
        Assert-True ($after -match [regex]::Escape($line)) "keeps human trailer: $line"
    }

    # The subject line must never be eaten. An unanchored "generated with" pattern deleted
    # "chore: delete files generated with claude" and silently promoted the body to the subject.
    $subjects = @(
        'chore: delete files generated with claude',
        'fix: stop copilot from reformatting the file',
        'docs: explain why we dropped the gemini adapter'
    )
    $index = 0
    foreach ($subject in $subjects) {
        $index++
        Set-Content -LiteralPath (Join-Path $testRoot "j$index.txt") -Value 'x' -Encoding ASCII
        & git add "j$index.txt" 2>&1 | Out-Null
        $msgPath = Join-Path $testRoot "j$index.msg"
        [IO.File]::WriteAllText($msgPath, "$subject`n`nBody must survive.`n", [Text.UTF8Encoding]::new($false))
        & git commit -q -F $msgPath 2>&1 | Out-Null
        $actualSubject = (& git log -1 --pretty=%s | Out-String).Trim()
        Assert-True ($actualSubject -eq $subject) "keeps the subject line: $subject"
    }

    # The emoji signature line, written as UTF-8 bytes so this file stays ASCII.
    $robot = [Text.Encoding]::UTF8.GetString([byte[]]@(0xF0, 0x9F, 0xA4, 0x96))
    $emojiLine = "$robot Generated with Cowork"
    Set-Content -LiteralPath (Join-Path $testRoot 'e1.txt') -Value 'x' -Encoding ASCII
    & git add 'e1.txt' 2>&1 | Out-Null
    $msgPath = Join-Path $testRoot 'e1.msg'
    [IO.File]::WriteAllText($msgPath, "chore: emoji case`n`nBody must survive.`n`n$emojiLine`n", [Text.UTF8Encoding]::new($false))
    & git commit -q -F $msgPath 2>&1 | Out-Null
    $after = (& git log -1 --pretty=%B | Out-String)
    Assert-True ($after -notmatch 'Cowork') 'strips an emoji-led signature line'
    Assert-True ($after -match 'Body must survive\.') 'keeps the body while stripping the emoji line'

    Write-Output 'commit-msg tests passed'
}
finally {
    Set-Location $repoRoot
    Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction SilentlyContinue
}
