# Installs the Firefox Workspace (needs administrator rights).
# Puts these into the Firefox program folder:
#   workspace\                   -> a copy of the app folder
#   mozilla.cfg                  -> a copy of app\helper.js
#   defaults/pref/autoconfig.js  -> tells Firefox to read mozilla.cfg at startup
# Run it again after editing anything in the app folder.
# Easiest way to run: double-click "Install Workspace.cmd" and click Yes.
$ff = 'C:\Program Files\Mozilla Firefox'
$here = $PSScriptRoot
Start-Transcript -Path (Join-Path $here 'install.log') -Force | Out-Null
try {
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $admin) { throw "Not running as administrator. Double-click 'Install Workspace.cmd' and click Yes on the prompt." }
  $ErrorActionPreference = 'Stop'
@"
// Firefox Workspace autoconfig
pref("general.config.filename", "mozilla.cfg");
pref("general.config.obscure_value", 0);
pref("general.config.sandbox_enabled", false);
"@ | Set-Content -Encoding ascii (Join-Path $ff 'defaults\pref\autoconfig.js')
  $dest = Join-Path $ff 'workspace'
  New-Item -ItemType Directory -Force (Join-Path $dest 'content') | Out-Null
  Copy-Item (Join-Path $here 'app\chrome.manifest') $dest -Force
  Copy-Item (Join-Path $here 'app\content\*') (Join-Path $dest 'content') -Force
  $cfg = "// Firefox Workspace (first line of this file must be a comment)`r`n" + (Get-Content -Raw -Encoding UTF8 (Join-Path $here 'app\helper.js'))
  [IO.File]::WriteAllText((Join-Path $ff 'mozilla.cfg'), $cfg, (New-Object Text.UTF8Encoding $false))
  Write-Host ""
  Write-Host "INSTALLED. Now close Firefox completely and open it again." -ForegroundColor Green
} catch {
  Write-Host ""
  Write-Host "FAILED: $_" -ForegroundColor Red
} finally {
  Stop-Transcript | Out-Null
  Read-Host "Press Enter to close"
}
