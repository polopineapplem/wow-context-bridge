param(
  [string]$GameRoot,
  [switch]$NoGame,
  [switch]$DryRun
)
# One-click "play" (D29), Windows: start the reader minimized and tied to the game
# (start.ps1 -ExitWithGame), then ask Battle.net to start WoW Forever (uid wowf).
# macOS uses play.command, which does the same in bash so the reader survives closing Terminal.
# Keep this file ASCII-only for Windows PowerShell 5.1.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
if (!(Test-IsWindows)) { Write-Host 'On macOS double-click play.command instead.'; exit 1 }

function Quote-Arg([string]$s) { '"' + $s.Replace('"','\"') + '"' }

$psExe=Get-PowerShellCommand
$readerArgs='-NoProfile -ExecutionPolicy Bypass -File ' + (Quote-Arg (Join-Path $PSScriptRoot 'start.ps1')) + ' -ExitWithGame'
if ($GameRoot) { $readerArgs+=' -GameRoot ' + (Quote-Arg $GameRoot) }
if ($DryRun) { Write-Host "[dry run] reader: $psExe $readerArgs" }
else {
  # start.ps1 exits at once if a reader is already running (mutex), so running this twice is safe.
  Start-Process -FilePath $psExe -ArgumentList $readerArgs -WorkingDirectory $PSScriptRoot -WindowStyle Minimized
  Write-Host 'Reader started (minimized). It stops by itself about 2 minutes after the game closes.'
}
if ($NoGame) { exit 0 }

function Find-BattleNet {
  $dirs=@()
  foreach ($k in 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Battle.net','HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Battle.net') {
    try { $p=Get-ItemProperty -LiteralPath $k -ErrorAction Stop; if ($p.InstallLocation) { $dirs+=$p.InstallLocation } } catch { }
  }
  foreach ($v in 'ProgramFiles(x86)','ProgramFiles') {
    $base=[Environment]::GetEnvironmentVariable($v)
    if ($base) { $dirs+=(Join-Path $base 'Battle.net') }
  }
  foreach ($d in $dirs) {
    $exe=Join-Path $d 'Battle.net.exe'
    if (Test-Path -LiteralPath $exe) { return $exe }
  }
  return $null
}

$bnet=Find-BattleNet
if (!$bnet) { Write-Host 'Battle.net not found. Start WoW Forever yourself; the reader is already running.'; exit 0 }
# Unverified whether Battle.net starts the game from this or only opens; either way the user can press Play.
$bnetArgs='--exec="launch_uid wowf"'
if ($DryRun) { Write-Host "[dry run] game: $bnet $bnetArgs"; exit 0 }
Start-Process -FilePath $bnet -ArgumentList $bnetArgs
Write-Host 'Asked Battle.net to start WoW Forever. If it only opens Battle.net, press Play there.'
