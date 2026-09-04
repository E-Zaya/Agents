[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$hookPath = Join-Path $repoRoot 'hooks\stop-guard.ps1'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ("zaya-stop-guard-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null

function Invoke-StopGuard {
    param([string]$AssistantText)

    $transcriptPath = Join-Path $testRoot (([guid]::NewGuid().ToString('N')) + '.jsonl')
    $record = @{
        type = 'assistant'
        message = @{ content = @(@{ type = 'text'; text = $AssistantText }) }
    } | ConvertTo-Json -Depth 10 -Compress
    [IO.File]::WriteAllText($transcriptPath, $record + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))

    $hookInput = @{ stop_hook_active = $false; transcript_path = $transcriptPath } | ConvertTo-Json -Compress
    $processInfo = [Diagnostics.ProcessStartInfo]::new()
    $processInfo.FileName = 'powershell.exe'
    $processInfo.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$hookPath`""
    $processInfo.UseShellExecute = $false
    $processInfo.RedirectStandardInput = $true
    $processInfo.RedirectStandardOutput = $true
    $processInfo.RedirectStandardError = $true
    $process = [Diagnostics.Process]::Start($processInfo)
    $process.StandardInput.Write($hookInput)
    $process.StandardInput.Close()
    $stdout = $process.StandardOutput.ReadToEnd().Trim()
    $stderr = $process.StandardError.ReadToEnd().Trim()
    $process.WaitForExit()
    return @{ ExitCode = $process.ExitCode; Stdout = $stdout; Stderr = $stderr }
}

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw "FAIL: $Message" }
    Write-Output "[PASS] $Message"
}

try {
    $decision = ([char]0x6C7A).ToString() + ([char]0x5B9A)
    $cause = ([char]0x539F).ToString() + ([char]0x56E0)
    $concept = ([char]0x6982).ToString() + ([char]0x5FF5)
    $forecast = ([char]0x4E88).ToString() + ([char]0x6E2C)
    $fullQuestion = [char]0xFF1F

    $missingLn = Invoke-StopGuard 'Work is complete.'
    Assert-True ($missingLn.ExitCode -eq 0 -and $missingLn.Stdout -match '"decision":"block"') 'blocks a response without LN'

    $questionOnly = Invoke-StopGuard ("Which option should I use" + $fullQuestion)
    Assert-True ($questionOnly.ExitCode -eq 0 -and [string]::IsNullOrEmpty($questionOnly.Stdout)) 'allows a question-only response'

    $versionQuestion = Invoke-StopGuard ("Use v1.2" + $fullQuestion)
    Assert-True ($versionQuestion.ExitCode -eq 0 -and [string]::IsNullOrEmpty($versionQuestion.Stdout)) 'allows a question containing a version number'

    $answerThenQuestion = Invoke-StopGuard 'Research is complete. Continue?'
    Assert-True ($answerThenQuestion.ExitCode -eq 0 -and $answerThenQuestion.Stdout -match '"decision":"block"') 'blocks an answer followed by a question'

    $withLn = Invoke-StopGuard "Work is complete.`nLN: [$decision] minimal change - scoped"
    Assert-True ($withLn.ExitCode -eq 0 -and [string]::IsNullOrEmpty($withLn.Stdout)) 'allows one valid trailing LN'

    $withThreeLn = Invoke-StopGuard "Done.`nLN: [$decision] 1`nLN: [$cause] 2`nLN: [$concept] 3"
    Assert-True ($withThreeLn.ExitCode -eq 0 -and [string]::IsNullOrEmpty($withThreeLn.Stdout)) 'allows three valid trailing LN lines'

    $tooManyLn = Invoke-StopGuard "Done.`nLN: [$decision] 1`nLN: [$cause] 2`nLN: [$concept] 3`nLN: [$forecast] 4"
    Assert-True ($tooManyLn.ExitCode -eq 0 -and $tooManyLn.Stdout -match '"decision":"block"') 'blocks four trailing LN lines'
}
finally {
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
    if ($resolvedTestRoot.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolvedTestRoot)) {
        Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
    }
}
