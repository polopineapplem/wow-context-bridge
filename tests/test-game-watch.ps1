# Mock tests for the reader tied to the game (D29): Step-GameWatch, Test-GameRunning's folder
# check, start.ps1 -ExitWithGame and play.ps1 -DryRun. Never starts or stops the game.
# Run: pwsh -NoProfile -File tests/test-game-watch.ps1   (Windows: powershell.exe -File ...)
# Keep this file ASCII-only for Windows PowerShell 5.1.
$ErrorActionPreference='Stop'
try { Remove-TypeData System.Array -ErrorAction Stop } catch { }
$root=Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'lib/common.ps1')
function Check($condition,$label) { if (!$condition) { throw "FAIL $label" }; Write-Host "PASS $label" }
$tmpBase=if ($env:TEMP) { $env:TEMP } else { [IO.Path]::GetTempPath() }
$tmp=Join-Path $tmpBase ('lcb-watch-'+[guid]::NewGuid())
$null=New-Item -ItemType Directory $tmp

# ---------- Decision logic ----------
$w=New-GameWatch 1000 120 1800
Check ((Step-GameWatch $w $false 1010) -eq 'run') 'game not started yet: keep reading'
Check ((Step-GameWatch $w $false 2799) -eq 'run') 'still waiting just before the start limit'
Check ((Step-GameWatch $w $false 2800) -eq 'game-not-started') 'game never started within the limit: stop'

$w=New-GameWatch 1000 120 1800
Check ((Step-GameWatch $w $true 1100) -eq 'run') 'game running: keep reading'
Check ((Step-GameWatch $w $false 1150) -eq 'run') 'game gone 50 s (client restart): keep reading'
Check ((Step-GameWatch $w $true 1200) -eq 'run') 'game back after restart: keep reading'
Check ((Step-GameWatch $w $false 1319) -eq 'run') 'game gone 119 s: keep reading'
Check ((Step-GameWatch $w $false 1320) -eq 'game-closed') 'game gone 120 s: stop'

$w=New-GameWatch 1000 120 1800
$null=Step-GameWatch $w $true 1001
Check ((Step-GameWatch $w $true 99999) -eq 'run') 'long session: the start limit no longer applies'

$w=New-GameWatch 1000 120 0
Check ((Step-GameWatch $w $false 999999) -eq 'run') 'WaitSeconds 0: wait for the game forever'

# ---------- Folder check ----------
# A folder that holds no client never matches, whatever else is running on this machine.
Check (!(Test-GameRunning (Join-Path $tmp '_forever_'))) 'no client from an unrelated folder counts as running'

# ---------- start.ps1 -ExitWithGame (no game for this folder: stops after the start limit) ----------
$ps=(Get-Process -Id $PID).Path
$out=Join-Path $tmp 'player.json'
$sw=[Diagnostics.Stopwatch]::StartNew()
$text=& $ps -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'start.ps1') -SkipInstall -LogPath (Join-Path $tmp 'missing.log') -OutputPath $out -GameRoot (Join-Path $tmp '_forever_') -ExitWithGame -GameWaitSeconds 3 2>&1 | Out-String
$sw.Stop()
Check ($text -match 'Game did not start; reader stopped') 'start.ps1 -ExitWithGame stops when the game never starts'
Check ($sw.Elapsed.TotalSeconds -lt 30) "start.ps1 stopped in time ($([int]$sw.Elapsed.TotalSeconds) s)"
Check (Test-Path -LiteralPath $out) 'player.json written before stopping'

# ---------- play.ps1 -DryRun (Windows only; changes nothing) ----------
if (Test-IsWindows) {
  $text=& $ps -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'play.ps1') -DryRun 2>&1 | Out-String
  Check ($text -match '\[dry run\] reader: .*start\.ps1" -ExitWithGame') 'play.ps1 starts start.ps1 with -ExitWithGame'
  Check ($text -match 'launch_uid wowf' -or $text -match 'Battle.net not found') 'play.ps1 asks Battle.net for WoW Forever (or says it is missing)'
}

Remove-Item -LiteralPath $tmp -Recurse -Force
Write-Host 'Mock tests only; not a live game test.'
