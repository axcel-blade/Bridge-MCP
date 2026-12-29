# Installation

## Requirements

| Component | Version |
|---|---|
| Adobe Bridge | 2022 or later. Tested with 2027 (17.0.2) on Windows. |
| Windows or macOS | Any version your Bridge supports |
| Node.js | 20.12 or later |
| pnpm | 10, through `corepack enable` |

## One-line installer

Read a script before you run it.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Bridge-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Bridge-MCP/install.sh | bash
```

The installer downloads the latest release, checks its SHA-256, and installs it to `%LOCALAPPDATA%\BridgeMCP` or
`~/Library/Application Support/BridgeMCP`. It then adds the script to Bridge and the server to the [MCP clients it finds](CLIENTS.md).

On Windows, the installer also installs Node.js and pnpm if they are missing, with winget and npm. On macOS, it installs Node.js with Homebrew, and pnpm.

## From source

```powershell
git clone https://github.com/axcel-blade/Bridge-MCP.git
cd Bridge-MCP
corepack enable
pnpm install
pnpm build
node dist/index.js install-script
```

Then add the server to your [MCP client](CLIENTS.md).

## Set up Bridge

The installers copy `bridge-mcp.jsx` to the `Startup Scripts` folder of every Bridge version they find:

- Windows: `%APPDATA%\Adobe\Bridge <year>\Startup Scripts`
- macOS: `~/Library/Application Support/Adobe/Bridge <year>/Startup Scripts`

Start Bridge, or restart it if it is open. Bridge asks once whether to enable the new script **Bridge MCP**. Choose **Yes**. You can change this
later in **Preferences > Startup Scripts**.

After you install a new Bridge version, run the installer again, or `node dist/index.js install-script` in the install folder.

## Check it

Restart your MCP client and ask: *"Check the Bridge status."* It should name your Bridge version. If not, run `scripts\diagnostics.ps1`
(macOS: `bash scripts/diagnostics.sh`) and see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Uninstall

Quit your AI clients first. The installer also removes what it installed.

Windows (PowerShell):

```powershell
& ([scriptblock]::Create((irm https://axcel-blade.github.io/Bridge-MCP/install.ps1))) -Uninstall
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Bridge-MCP/install.sh | bash -s -- --uninstall
```

This removes the install folder, its `bridge` entries in your MCP clients, its script in Bridge and `~/.bridge-mcp`. Client entries that start
another copy of the server stay, and so do your photos, files in the install folder's `output`, Node.js and pnpm. For a custom folder, add
`-InstallDir` (macOS: `--dir`).

If you installed from source, run `node dist/index.js remove-script`, remove the `bridge` entry from your clients, and delete the project folder and `~/.bridge-mcp`.
