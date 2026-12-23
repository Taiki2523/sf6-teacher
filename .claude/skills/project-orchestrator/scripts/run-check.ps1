# Usage: run-check.ps1 LOG COMMAND [ARGS...]. Keep this file ASCII only.
if ($args.Count -lt 2) {
    Write-Output 'Usage: run-check.ps1 LOG COMMAND [ARGS...]'
    exit 2
}

$log = $args[0]
$command = $args[1]
$rest = @($args | Select-Object -Skip 2)
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
# Create the log first so an unwritable path is not reported as a test failure.
try {
    $path = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($log)
    [IO.File]::WriteAllText($path, '', $utf8)
} catch {
    Write-Output "Cannot write the log: $log"
    exit 2
}

$global:LASTEXITCODE = 0
try {
    $lines = @(& $command @rest 2>&1 | ForEach-Object { "$_" })
    $status = $LASTEXITCODE
} catch {
    $lines = @("$_")
    $status = 1
}
[IO.File]::WriteAllLines($path, [string[]]$lines, $utf8)
if ($status -eq 0) {
    Write-Output "PASS (0) - $log"
} else {
    Write-Output "FAIL ($status) - $log"
}
exit $status
