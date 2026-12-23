# Runs every required check listed in harness/checks. Keep this file ASCII only.
param([ValidateSet('local', 'ci')][string]$Mode = 'local')

$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root -ErrorAction Stop
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
$env:PYTHONUTF8 = '1'

$lines = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'checks') -Encoding UTF8 -ErrorAction Stop
$prefix = '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; ' +
    "`$ErrorActionPreference = 'Stop'; `$ProgressPreference = 'SilentlyContinue'; `$global:LASTEXITCODE = 0`n"
$count = 0
$result = 0
foreach ($line in $lines) {
    $command = $line.Trim()
    if (-not $command -or $command.StartsWith('#')) { continue }
    if ($command.StartsWith('shared: ')) {
        $command = $command.Substring(8)
    } elseif ($command.StartsWith('ci: ')) {
        if ($Mode -ne 'ci') { continue }
        $command = $command.Substring(4)
    } elseif ($Mode -ne 'local') {
        continue
    }
    $count++
    # A child process isolates each check, so "exit" or "throw" fails only that check.
    $env:HARNESS_CHECK = $prefix + $command + "`nexit `$LASTEXITCODE"
    # Start the process through .NET: PowerShell 5.1 rewrites stderr of native commands as error records.
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $env:ComSpec
    $info.Arguments = "/d /c `"powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command `"& ([scriptblock]::Create(`$env:HARNESS_CHECK))`" 2>&1 <nul`""
    $info.WorkingDirectory = $root
    $info.UseShellExecute = $false
    $info.RedirectStandardOutput = $true
    $info.StandardOutputEncoding = $utf8
    $process = [System.Diagnostics.Process]::Start($info)
    $output = $process.StandardOutput.ReadToEnd().Trim()
    $process.WaitForExit()
    $code = $process.ExitCode
    if ($code -eq 0) {
        Write-Output "check $count PASS (0)"
    } else {
        Write-Output "check $count FAIL ($code): $command"
        $output | Write-Output
        $result = 1
    }
}
if ($count -eq 0) {
    Write-Output 'FAIL: no required checks are configured'
    exit 1
}
exit $result
