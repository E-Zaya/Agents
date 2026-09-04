[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

function Write-WarningAndAllow {
    param([string]$Message)
    [Console]::Error.WriteLine("zaya Stop guard warning: $Message")
    exit 0
}

try {
    $rawInput = [Console]::In.ReadToEnd()
    if ([string]::IsNullOrWhiteSpace($rawInput)) {
        Write-WarningAndAllow 'input was empty'
    }

    $hookInput = $rawInput | ConvertFrom-Json
    if ($hookInput.stop_hook_active -eq $true) {
        exit 0
    }

    $transcriptPath = [string]$hookInput.transcript_path
    if ($transcriptPath -match '^/([A-Za-z])/(.*)$') {
        $transcriptPath = '{0}:/{1}' -f $Matches[1], $Matches[2]
    }
    if ([string]::IsNullOrWhiteSpace($transcriptPath) -or -not (Test-Path -LiteralPath $transcriptPath -PathType Leaf)) {
        Write-WarningAndAllow 'transcript_path was missing or unreadable'
    }

    $lastAssistantText = $null
    foreach ($line in Get-Content -LiteralPath $transcriptPath -Encoding UTF8) {
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        try {
            $record = $line | ConvertFrom-Json
        }
        catch {
            continue
        }
        if ($record.type -ne 'assistant') { continue }

        $textBlocks = @(
            $record.message.content |
                Where-Object { $_.type -eq 'text' } |
                ForEach-Object { [string]$_.text }
        )
        if ($textBlocks.Count -gt 0) {
            $lastAssistantText = $textBlocks -join "`n"
        }
    }

    if ([string]::IsNullOrWhiteSpace($lastAssistantText)) {
        Write-WarningAndAllow 'no assistant text was found'
    }

    $responseLines = @(
        $lastAssistantText.TrimEnd() -split "`r?`n" |
            ForEach-Object { $_.TrimEnd() } |
            Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    )

    $onlyQuestions = $responseLines.Count -gt 0 -and @(
        $responseLines | Where-Object {
            $_ -notmatch '(?:\?|\uFF1F)$' -or $_ -match '(?:!|\u3002|\uFF01|[.](?:\s|$))'
        }
    ).Count -eq 0
    if ($onlyQuestions) {
        exit 0
    }

    # Keep this file ASCII-only so Windows PowerShell 5 can parse it without a BOM.
    $lnPattern = '^LN: \[(\u6C7A\u5B9A|\u539F\u56E0|\u6982\u5FF5|\u4E88\u6E2C)\]\s+.+'
    $trailingLnCount = 0
    for ($index = $responseLines.Count - 1; $index -ge 0; $index--) {
        if ($responseLines[$index] -match $lnPattern) {
            $trailingLnCount++
            continue
        }
        break
    }

    if ($trailingLnCount -ge 1 -and $trailingLnCount -le 3) {
        exit 0
    }

    @{
        decision = 'block'
        reason = 'The response must end with 1-3 Learning Note lines. See rules/learning-note.md.'
    } | ConvertTo-Json -Compress
    exit 0
}
catch {
    Write-WarningAndAllow $_.Exception.Message
}
