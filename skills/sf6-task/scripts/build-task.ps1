# Builds the task page from a JSON file. See ../SKILL.md for the data format.
# Keep this file ASCII only: Windows PowerShell 5.1 misreads UTF-8 without a BOM.
param(
    [Parameter(Mandatory = $true)][string]$Vault,
    [Parameter(Mandatory = $true)][string]$Data,
    [string]$Out,
    [switch]$NoOpen
)
$ErrorActionPreference = 'Stop'
function U([string]$s) { [regex]::Unescape($s) }

$skill = Split-Path -Parent $PSScriptRoot
$vault = (Resolve-Path -LiteralPath $Vault).ProviderPath.TrimEnd('\')
# <vault>/kyara settei.md marks a vault
if (-not (Test-Path -LiteralPath (Join-Path $vault (U '\u30ad\u30e3\u30e9\u8a2d\u5b9a.md')))) {
    [Console]::Error.WriteLine("Not written: $vault is not a training vault")
    exit 1
}
if (-not $Out) { $Out = Join-Path $vault (U '\u4eca\u65e5\u306e\u30bf\u30b9\u30af.html') }   # kyou no tasuku.html
$Out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
# <vault>/konbo/konbo-reshipi
$comboDir = Join-Path $vault (U '\u30b3\u30f3\u30dc\\\u30b3\u30f3\u30dc\u30ec\u30b7\u30d4')
$kinds = @((U '\u30c8\u30ec\u30e2'), (U '\u5b9f\u6226'), (U '\u305d\u306e\u4ed6'))   # toremo, jissen, sonota
$sources = @((U '\u4e88\u5b9a'), (U '\u63d0\u6848'))                                 # yotei, teian

$utf8 = New-Object System.Text.UTF8Encoding($false)
$json = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $Data).ProviderPath, $utf8)
$d = $json | ConvertFrom-Json

$errors = New-Object System.Collections.ArrayList
$parsed = [datetime]::MinValue
if (-not [datetime]::TryParseExact([string]$d.date, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture, 'None', [ref]$parsed)) {
    [void]$errors.Add('date must be YYYY-MM-DD')
}
if (-not $d.theme) { [void]$errors.Add('theme is required') }
if (-not ($d.tasks -is [array]) -or $d.tasks.Count -eq 0) { [void]$errors.Add('tasks must be a non-empty array') }

$seen = @{}
$combos = [ordered]@{}
foreach ($t in @($d.tasks)) {
    if ($null -eq $t) { continue }
    $id = [string]$t.id
    if ($id -notmatch '^[A-Za-z0-9-]+$') { [void]$errors.Add("id '$id' must be letters, digits, hyphens") }
    elseif ($seen.ContainsKey($id)) { [void]$errors.Add("id '$id' is duplicated") }
    $seen[$id] = $true
    if (-not $t.title) { [void]$errors.Add("${id}: title is required") }
    if ($kinds -cnotcontains $t.kind) { [void]$errors.Add("${id}: kind must be one of $($kinds -join ', ')") }
    if ($sources -cnotcontains $t.source) { [void]$errors.Add("${id}: source must be one of $($sources -join ', ')") }
    if ($null -ne $t.steps -and -not ($t.steps -is [array])) { [void]$errors.Add("${id}: steps must be an array") }
    if ($t.count_label -and $t.kind -ne $kinds[0]) { [void]$errors.Add("${id}: count_label is only for $($kinds[0])") }
    if ($t.combo) {
        $c = [string]$t.combo
        $note = Join-Path $comboDir "$c.md"
        if ($c -notmatch '^C\d+$' -or -not (Test-Path -LiteralPath $note)) {
            [void]$errors.Add("${id}: combo note '$c' was not found")
            continue
        }
        $text = [IO.File]::ReadAllText($note, $utf8)
        $info = [ordered]@{}
        foreach ($p in 'recipe', 'position', 'notes') {
            $m = [regex]::Match($text, "(?m)^combo_${p}:[ \t]*(.*?)[ \t]*\r?$")
            $info[$p] = $m.Groups[1].Value.Trim('"')
        }
        if (-not $info.recipe) { [void]$errors.Add("${id}: combo_recipe is empty in $c") }
        $combos[$c] = $info
    }
}
if ($errors.Count) {
    [Console]::Error.WriteLine("Not written:`n- " + ($errors -join "`n- "))
    exit 1
}

# Escaping '<' keeps any text from closing the script element.
$payload = '{"vault":' + (ConvertTo-Json (Split-Path -Leaf $vault)) +
    ',"combos":' + (ConvertTo-Json $combos -Depth 4 -Compress) +
    ',"plan":' + $json.Trim([char]0xFEFF, ' ', "`r", "`n", "`t") + '}'
$payload = $payload.Replace('<', '\u003c')
$html = [IO.File]::ReadAllText((Join-Path $skill 'assets\template.html'), $utf8)
if (-not $html.Contains('__TASK_DATA__')) { throw 'template.html has no __TASK_DATA__' }
[IO.File]::WriteAllText($Out, $html.Replace('__TASK_DATA__', $payload), $utf8)
"OK: $(@($d.tasks).Count) task(s) -> $Out"

# Opens in the app Windows uses for .html files. The page is already written, so a failure here is only a warning.
if (-not $NoOpen) {
    try { Start-Process -FilePath $Out; 'Opened in the default browser' }
    catch { Write-Warning "Could not open the page: $($_.Exception.Message)" }
}
