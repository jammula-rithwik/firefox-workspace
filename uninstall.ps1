# Turns the Firefox Workspace off (needs administrator rights). Restart Firefox afterwards.
# Easiest way to run: double-click "Uninstall Workspace.cmd" and click Yes.
$ff = 'C:\Program Files\Mozilla Firefox'
try {
  Remove-Item (Join-Path $ff 'defaults\pref\autoconfig.js'), (Join-Path $ff 'mozilla.cfg') -ErrorAction Stop
  if (Test-Path (Join-Path $ff 'workspace\chrome.manifest')) { Remove-Item -Recurse (Join-Path $ff 'workspace') -ErrorAction Stop }
  Write-Host "Removed. Restart Firefox. (Reset your home page in Settings > Home because it still points to the workspace.)" -ForegroundColor Green
} catch { Write-Host "FAILED: $_" -ForegroundColor Red }
Read-Host "Press Enter to close"
