# Links every skill in this project into the personal skill folders of Claude and Codex.
# Run it again after this folder is moved or renamed: links whose target is gone are made again.
# Existing folders and links to other places are left alone.
# Keep this file ASCII only: Windows PowerShell 5.1 misreads UTF-8 without a BOM.
param([string]$HomeDir = $env:USERPROFILE)
$ErrorActionPreference = 'Stop'
$failed = $false
foreach ($root in '.claude\skills', '.agents\skills') {
    $dir = Join-Path $HomeDir $root
    [void](New-Item -ItemType Directory -Force -Path $dir)
    foreach ($skill in Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'skills') -Directory) {
        $link = Join-Path $dir $skill.Name
        # Test-Path follows links, so a broken link has to be found by listing the folder.
        $now = Get-ChildItem -LiteralPath $dir -Force | Where-Object { $_.Name -eq $skill.Name }
        $target = if ($now -and $now.LinkType) { ([string]@($now.Target)[0]).TrimEnd('\') }
        if ($target -eq $skill.FullName) { "ok: $link"; continue }
        if ($target -and -not (Test-Path -LiteralPath $target)) {
            # Deletes only the link itself.
            [IO.Directory]::Delete($link, $false)
            "removed a broken link: $link"
            $now = $null
        }
        if ($now) { Write-Warning "skipped, something else is there: $link"; $failed = $true; continue }
        [void](New-Item -ItemType Junction -Path $link -Target $skill.FullName)
        "linked: $link -> $($skill.FullName)"
    }
}
if ($failed) { exit 1 }
