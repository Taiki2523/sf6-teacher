# Writes one note per move from the rows made by extract-frames.js. See ../SKILL.md.
# Keep this file ASCII only: Windows PowerShell 5.1 misreads UTF-8 without a BOM.
param(
    [Parameter(Mandatory = $true)][string]$Vault,
    [Parameter(Mandatory = $true)][string]$Data,
    [Parameter(Mandatory = $true)][long]$Sum,
    [Parameter(Mandatory = $true)][string]$Retrieved,
    [string]$Year,
    [string]$Act
)
$ErrorActionPreference = 'Stop'
function U([string]$s) { [regex]::Unescape($s) }
function Fail([string]$m) { [Console]::Error.WriteLine("Not written: $m"); exit 1 }

$utf8 = New-Object System.Text.UTF8Encoding($false)
$vaultPath = (Resolve-Path -LiteralPath $Vault).ProviderPath
$combo = Join-Path $vaultPath (U '\u30b3\u30f3\u30dc')                                        # konbo
$dir = Join-Path $combo (U '\u30d5\u30ec\u30fc\u30e0\u30c7\u30fc\u30bf')                      # fureemu deeta
$index = Join-Path $combo (U '\u30d5\u30ec\u30fc\u30e0\u8868.md')                             # fureemu hyou.md
if (-not (Test-Path -LiteralPath $dir) -or -not (Test-Path -LiteralPath $index)) { Fail 'this is not a vault made by new-vault.ps1' }
if (Get-ChildItem -LiteralPath $dir -Filter *.md) { Fail 'the vault already has frame notes. Update them one by one instead' }
if ($Retrieved -notmatch '^\d{4}-\d{2}-\d{2}$') { Fail 'Retrieved must be YYYY-MM-DD' }
foreach ($n in $Year, $Act) { if ($n -and $n -notmatch '^\d+$') { Fail 'Year and Act must be numbers' } }

$text = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $Data).ProviderPath, $utf8).Replace("`r", '').Trim("`n")
[long]$h = 0
foreach ($ch in $text.ToCharArray()) { $h = ($h * 31 + [int]$ch) % 4294967291 }
if ($h -ne $Sum) { Fail "the rows differ from the page (sum $h, expected $Sum). Copy them again" }

$lines = $text.Split("`n")
$keys = $lines[0].Split('|')
$numbers = 'order', 'startup', 'guard_min', 'guard_max'
$note = [IO.File]::ReadAllText((Join-Path (Split-Path -Parent $PSScriptRoot) 'assets\frame-note.md'), $utf8).Replace("`r", '')
$out = [ordered]@{}
$groups = New-Object System.Collections.ArrayList
foreach ($line in ($lines | Select-Object -Skip 1)) {
    $v = $line.Split('|')
    if ($v.Count -ne $keys.Count) { Fail "wrong number of columns: $line" }
    $r = @{}
    for ($i = 0; $i -lt $keys.Count; $i++) { $r[$keys[$i]] = $v[$i] }
    if (-not $r.file -or $r.file.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0) { Fail "bad file name: $($r.file)" }
    if ($out.Contains($r.file)) { Fail "duplicated file name: $($r.file)" }
    $fm = "---`n"
    foreach ($k in $keys) {
        if ($k -eq 'file' -or ($k -eq 'guard_note' -and -not $r[$k])) { continue }
        if ($numbers -contains $k) { $fm += ("frame_${k}: " + $r[$k]).TrimEnd() + "`n" }
        else { $fm += "frame_${k}: `"" + $r[$k].Replace('\', '\\').Replace('"', '\"') + "`"`n" }
    }
    $out[$r.file] = $fm + "---`n`n" + $note.Replace('{{file}}', $r.file).Replace('{{group}}', $r.group)
    if (-not $groups.Contains($r.group)) { [void]$groups.Add($r.group) }
}

foreach ($f in $out.Keys) { [IO.File]::WriteAllText((Join-Path $dir "$f.md"), $out[$f], $utf8) }
$t = [IO.File]::ReadAllText($index, $utf8).Replace("`r", '')
$t = [regex]::Replace($t, '(?m)^retrieved:.*$', "retrieved: $Retrieved")
if ($Year) { $t = [regex]::Replace($t, '(?m)^sf6_year:.*$', "sf6_year: $Year") }
if ($Act) { $t = [regex]::Replace($t, '(?m)^sf6_act:.*$', "sf6_act: $Act") }
foreach ($g in $groups) { if ($t -notmatch "(?m)^## $([regex]::Escape($g))$") { $t = $t.TrimEnd("`n") + "`n`n## $g`n" } }
[IO.File]::WriteAllText($index, $t, $utf8)
"OK: $($out.Count) move(s) in $($groups.Count) group(s)"
