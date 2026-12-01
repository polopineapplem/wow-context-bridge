#!/bin/bash
# macOS one-click "play" (D29): start the reader in the background, tied to the game
# (start.ps1 -ExitWithGame), then ask Battle.net to start WoW Forever (uid wowf).
# Needs PowerShell 7 (pwsh); see INSTALL.md. The reader's output goes to
# ~/Library/Logs/wow-context-bridge/reader.log, so this Terminal window can be closed.
cd "$(dirname "$0")" || exit 1
PWSH="$(command -v pwsh)"
for c in /usr/local/bin/pwsh /opt/homebrew/bin/pwsh "$HOME/.local/bin/pwsh" /usr/local/microsoft/powershell/7/pwsh; do
  [ -z "$PWSH" ] && [ -x "$c" ] && PWSH="$c"
done
if [ -z "$PWSH" ]; then
  echo "PowerShell 7 (pwsh) not found. Install it first:  brew install --cask powershell"
  read -r -p "Press Enter to close." _; exit 1
fi
LOGDIR="$HOME/Library/Logs/wow-context-bridge"
mkdir -p "$LOGDIR"
# start.ps1 exits at once if a reader is already running (mutex), so running this twice is safe.
nohup "$PWSH" -NoProfile -File ./start.ps1 -ExitWithGame "$@" >"$LOGDIR/reader.log" 2>&1 &
echo "Reader started in the background (log: $LOGDIR/reader.log)."
echo "It stops by itself about 2 minutes after the game closes."
# Unverified whether Battle.net starts the game from this or only opens; either way press Play there.
if open -a "Battle.net" --args --exec="launch_uid wowf" 2>/dev/null; then
  echo "Asked Battle.net to start WoW Forever. If it only opens Battle.net, press Play there."
else
  echo "Battle.net not found. Start WoW Forever yourself; the reader is already running."
fi
sleep 2
