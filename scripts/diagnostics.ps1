<# Checks the runtime, Bridge, the script in it, the connection, the build, the Claude Desktop config and the latest log. #>
. "$PSScriptRoot\common.ps1"
$ErrorActionPreference = 'Continue'

Write-Step 'Runtime'
Test-Node | Out-Null; Test-Pnpm | Out-Null
Write-Ok "Windows: $([Environment]::OSVersion.VersionString), PowerShell $($PSVersionTable.PSVersion)"

Write-Step 'Bridge'
$exes = @(Get-ChildItem (Join-Path $env:ProgramFiles 'Adobe\Adobe Bridge *\Adobe Bridge.exe') -ErrorAction SilentlyContinue)
if ($exes) { $exes | ForEach-Object { Write-Ok "Installed: $($_.Directory.Name), version $($_.VersionInfo.ProductVersion)" } }
else { Write-Warn2 "Not found in $(Join-Path $env:ProgramFiles 'Adobe')" }
if (Get-Process 'Adobe Bridge' -ErrorAction SilentlyContinue) { Write-Ok 'Running' } else { Write-Warn2 'Not running' }

Write-Step 'Script in Bridge'
$scripts = @(Get-ChildItem (Join-Path $env:APPDATA 'Adobe\Bridge *\Startup Scripts\bridge-mcp.jsx') -ErrorAction SilentlyContinue)
if ($scripts) { $scripts | ForEach-Object { Write-Ok $_.FullName } } else { Write-Fail 'Not installed. Run: node dist\index.js install-script' }
$status = Join-Path $env:USERPROFILE '.bridge-mcp\bridge\status.json'
if (Test-Path $status) {
  $age = ([DateTime]::UtcNow - (Get-Item $status).LastWriteTimeUtc).TotalSeconds
  if ($age -lt 15) { Write-Ok 'Connected' }
  else { Write-Fail "No sign of the script for $([int]$age) seconds. Start Bridge and close any dialog in it." }
} else { Write-Fail 'The script has never run. Install it, restart Bridge and choose Yes if Bridge asks to enable it.' }

Write-Step 'Server'
$entry = Join-Path $ProjectRoot 'dist\index.js'
if (Test-Path $entry) { Write-Ok (& node $entry --version) } else { Write-Fail 'dist\index.js is missing - run: pnpm build' }

Write-Step 'Claude Desktop config'
$cfg = Join-Path $env:APPDATA 'Claude\claude_desktop_config.json'
if (Test-Path $cfg) {
  $server = (Get-Content $cfg -Raw | ConvertFrom-Json).mcpServers.'bridge'
  if ($server) { Write-Ok "bridge: $($server.args -join ' ')" } else { Write-Warn2 'No "bridge" server entry' }
} else { Write-Warn2 "$cfg not found" }

Write-Step 'Logs'
$latest = Get-ChildItem (Join-Path $ProjectRoot 'logs') -Filter '*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($latest) { Write-Ok $latest.FullName; Get-Content $latest.FullName -Tail 5 } else { Write-Warn2 'No logs yet' }
