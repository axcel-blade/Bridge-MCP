# Configuration

## Settings

All are optional. Set them in your MCP client's `env` block, or in a `.env` file in the project folder (see `.env.example`).
The client's values win.

| Variable | Default | Purpose |
|---|---|---|
| `BRIDGE_ADAPTER` | `auto` | `auto` uses the real Bridge. `mock` simulates it, for testing. |
| `BRIDGE_TIMEOUT_MS` | `60000` | How long to wait for Bridge to answer a call |
| `ALLOWED_PATHS` | `~/Pictures` | Folders the server may read and write, separated by `;`. Use full paths. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `LOG_DIR` | `logs` | Log folder, relative to the project folder |

If OneDrive or another service moved your Pictures folder, set `ALLOWED_PATHS` to its real place.

To add the server to a client, see [CLIENTS.md](CLIENTS.md).

## Installer options

| Windows | macOS | Environment variable | Effect |
|---|---|---|---|
| `-Version 1.0.0` | `--version 1.0.0` | `BRIDGE_MCP_VERSION` | Install that version |
| `-InstallDir D:\Tools\BridgeMCP` | `--dir ~/tools/bridge` | `BRIDGE_MCP_DIR` | Install folder |
| `-Archive file.zip` | `--archive file.zip` | | Install from a local release ZIP |
| `-NoClients` | `--no-clients` | `BRIDGE_MCP_CONFIGURE_CLIENTS=0` | Leave MCP client configs alone |
| `-NoScript` | `--no-script` | `BRIDGE_MCP_INSTALL_SCRIPT=0` | Do not install the script for Bridge |
| `-Uninstall` | `--uninstall` | `BRIDGE_MCP_UNINSTALL=1` | [Uninstall](INSTALLATION.md#uninstall) |

The install folder's contents are replaced on every run, except `.env`, `output` and `logs`. Use a folder of its own.

## Commands

Run these in the project or install folder:

| Command | Effect |
|---|---|
| `node dist/index.js install-script` | Install the script for every Bridge version that is found |
| `node dist/index.js remove-script` | Remove it |
| `node dist/index.js --version` | Show the version |
