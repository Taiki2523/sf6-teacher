# Creates an empty training vault for another character. See ../SKILL.md for the data format.
# Keep this file ASCII only: Windows PowerShell 5.1 misreads UTF-8 without a BOM.
param([Parameter(Mandatory = $true)][string]$Data)
$ErrorActionPreference = 'Stop'
function Fail([string]$m) { [Console]::Error.WriteLine("Not created: $m"); exit 1 }

$utf8 = New-Object System.Text.UTF8Encoding($false)
$skill = Split-Path -Parent $PSScriptRoot
# The skill may be a copy or a link to the project. The path check below needs the real folder.
$item = Get-Item -LiteralPath $skill
if ($item.LinkType) { $skill = @($item.Target)[0] }
$project = (Resolve-Path -LiteralPath (Join-Path $skill '..\..')).ProviderPath.TrimEnd('\')
$skeleton = Join-Path $skill 'assets\vault'
$d = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $Data).ProviderPath, $utf8) | ConvertFrom-Json

$fields = 'character', 'control_type', 'current_rank', 'target_rank', 'frame_source'
$values = @{}
foreach ($k in $fields) {
    $values[$k] = ([string]$d.$k).Trim()
    if ($values[$k] -match '["\\\r\n]') { Fail "$k has a character that cannot be used" }
}
foreach ($k in 'character', 'control_type') { if (-not $values[$k]) { Fail "$k is required" } }
if ($values.frame_source -and $values.frame_source -notmatch '^https://www\.streetfighter\.com/6/ja-jp/character/[a-z0-9_-]+/frame$') { Fail 'frame_source must be the official frame page' }
if (-not [IO.Path]::IsPathRooted([string]$d.path) -or [string]$d.path -notmatch '^[A-Za-z]:[\\/]') { Fail 'path must be an absolute path' }
$target = [IO.Path]::GetFullPath([string]$d.path).TrimEnd('\')
$cmp = [StringComparison]::OrdinalIgnoreCase
if ("$target\".StartsWith("$project\", $cmp) -or "$project\".StartsWith("$target\", $cmp)) { Fail 'the new vault must be outside the skills folder' }
if (Test-Path -LiteralPath $target) {
    if (-not (Test-Path -LiteralPath $target -PathType Container)) { Fail "$target is a file" }
    # A vault just made in Obsidian has only its settings files and a welcome note (youkoso.md).
    $fresh = '.obsidian', 'Welcome.md', ([regex]::Unescape('\u3088\u3046\u3053\u305d.md'))
    $settings = 'app.json', 'appearance.json', 'core-plugins.json', 'graph.json', 'workspace.json'
    $other = @(Get-ChildItem -LiteralPath $target -Force | Where-Object { $fresh -notcontains $_.Name })
    $dot = Join-Path $target '.obsidian'
    if (Test-Path -LiteralPath $dot) { $other += @(Get-ChildItem -LiteralPath $dot -Force | Where-Object { $settings -notcontains $_.Name }) }
    if ($other) { Fail "$target already has other files: $(($other | Select-Object -First 5 | ForEach-Object { $_.Name }) -join ', ')" }
}
$gitFrom = [string]$d.git_from
if ($gitFrom -and -not (Test-Path -LiteralPath (Join-Path $gitFrom '.git'))) { Fail 'git_from must be an existing vault that uses Git' }
for ($p = Split-Path -Parent $target; $p; $p = Split-Path -Parent $p) {
    if (Test-Path -LiteralPath (Join-Path $p '.git')) { Fail "$p is a Git repository. Choose a folder outside it" }
}

# Without a usable Git the vault could not keep its records, so stop before creating anything.
$git = (& (Join-Path $PSScriptRoot 'check-env.ps1') | Out-String | ConvertFrom-Json).git
if ($git.status -ne 'ok') { Fail "Git $($git.required) or later is required ($($git.status) $($git.version))" }

[void](New-Item -ItemType Directory -Force -Path $target)
foreach ($f in Get-ChildItem -LiteralPath $skeleton -Recurse -File -Force) {
    $name = $f.FullName.Substring($skeleton.Length + 1)
    if ($name -eq '_gitignore') { $name = '.gitignore' }   # npm does not ship files named .gitignore
    $to = Join-Path $target $name
    [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to))
    $t = [IO.File]::ReadAllText($f.FullName, $utf8)
    foreach ($k in $fields) { $t = $t.Replace("{{$k}}", $values[$k]) }
    [IO.File]::WriteAllText($to, $t, $utf8)
}
"OK: $target"

# Git writes notices to stderr, which must not stop the script.
$ErrorActionPreference = 'Continue'
git -C $target init -q -b main
if ($LASTEXITCODE) { Write-Warning 'git init failed. The files were created without Git'; exit 0 }
git -C $target config core.quotepath false
foreach ($k in 'user.name', 'user.email') {
    if (-not (git -C $target config $k)) {
        $v = if ($gitFrom) { git -C $gitFrom config $k }
        if ($v) { git -C $target config $k $v } else { Write-Warning "Git $k is not set" }
    }
}
'Git: initialized, not committed yet'
