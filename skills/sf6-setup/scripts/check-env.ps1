# Reports whether Node.js, Git and Obsidian are ready, as JSON. Changes nothing. See ../SKILL.md.
# Keep this file ASCII only: Windows PowerShell 5.1 misreads UTF-8 without a BOM.
# A native command that writes to stderr must not stop the script.
$ErrorActionPreference = 'Continue'

function Test-Tool([string]$name, [version]$required) {
    $found = $null
    $command = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) {
        $text = (& $command.Source --version 2>$null) -join ' '
        if ($text -match '\d+\.\d+(\.\d+)?') { $found = [version]$Matches[0] }
    }
    # A command that exists but cannot report its version is not usable either.
    $status = if (-not $found) { 'missing' } elseif ($found -lt $required) { 'old' } else { 'ok' }
    [ordered]@{ status = $status; version = "$found"; required = "$required" }
}

# Obsidian is not on PATH. Look in the usual folders and at the program that opens obsidian:// links.
$programs = @(foreach ($base in $env:LOCALAPPDATA, "$env:LOCALAPPDATA\Programs", $env:ProgramFiles) {
    if ($base) { "$base\Obsidian\Obsidian.exe" }
})
$key = Get-Item -LiteralPath 'Registry::HKEY_CLASSES_ROOT\obsidian\shell\open\command' -ErrorAction SilentlyContinue
if ($key -and [string]$key.GetValue('') -match '^\s*(?:"([^"]+)"|(\S+))') { $programs += "$($Matches[1])$($Matches[2])" }
$obsidian = @($programs | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf })

[ordered]@{
    node = Test-Tool 'node' '22.18'
    git = Test-Tool 'git' '2.28'
    obsidian = [ordered]@{ status = $(if ($obsidian) { 'ok' } else { 'missing' }) }
} | ConvertTo-Json
