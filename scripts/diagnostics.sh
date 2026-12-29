#!/usr/bin/env bash
# Checks the runtime, Bridge, the script in it, the connection, the build, the Claude Desktop config and the latest log.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "=== Runtime ==="
echo "node $(node -v 2>/dev/null || echo 'not found')"
echo "pnpm $(pnpm -v 2>/dev/null || echo 'not found (run: corepack enable)')"

echo "=== Bridge ==="
APPS=(/Applications/Adobe\ Bridge\ */Adobe\ Bridge*.app)
if [[ -d "${APPS[0]}" ]]; then printf 'installed: %s\n' "${APPS[@]}"; else echo "not found in /Applications"; fi
if pgrep -f "MacOS/Adobe Bridge" >/dev/null; then echo "running"; else echo "not running"; fi

echo "=== Script in Bridge ==="
SCRIPTS=("$HOME/Library/Application Support/Adobe/Bridge "*"/Startup Scripts/bridge-mcp.jsx")
if [[ -f "${SCRIPTS[0]}" ]]; then printf 'installed: %s\n' "${SCRIPTS[@]}"; else echo "not installed (run: node dist/index.js install-script)"; fi
STATUS="$HOME/.bridge-mcp/bridge/status.json"
if [[ ! -f "$STATUS" ]]; then
  echo "The script has never run. Install it, restart Bridge and choose Yes if Bridge asks to enable it."
elif node -e 'process.exit(Date.now() - require("fs").statSync(process.argv[1]).mtimeMs < 15000 ? 0 : 1)' "$STATUS"; then
  echo "connected"
else
  echo "No recent sign of the script. Start Bridge and close any dialog in it."
fi

echo "=== Server ==="
if [[ -f "$ROOT/dist/index.js" ]]; then node "$ROOT/dist/index.js" --version; else echo "dist/index.js is missing. Run: pnpm build"; fi

echo "=== Claude Desktop config ==="
CFG="$HOME/Library/Application Support/Claude/claude_desktop_config.json"
if grep -q '"bridge"' "$CFG" 2>/dev/null; then echo "bridge is configured"; else echo "no \"bridge\" server entry"; fi

echo "=== Logs ==="
LATEST="$(ls -t "$ROOT"/logs/*.log 2>/dev/null | head -n 1)"
if [[ -n "$LATEST" ]]; then echo "$LATEST"; tail -n 5 "$LATEST"; else echo "no logs yet"; fi
