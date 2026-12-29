# Bridge MCP

[![CI](https://github.com/axcel-blade/Bridge-MCP/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/axcel-blade/Bridge-MCP/actions/workflows/ci.yml)
[![CD](https://github.com/axcel-blade/Bridge-MCP/actions/workflows/cd.yml/badge.svg)](https://github.com/axcel-blade/Bridge-MCP/actions/workflows/cd.yml)
[![Latest release](https://img.shields.io/github/v/release/axcel-blade/Bridge-MCP?display_name=tag&logo=github)](https://github.com/axcel-blade/Bridge-MCP/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-c4f82a)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-20.12%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/packaging-pnpm-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Bridge](https://img.shields.io/badge/Bridge-2022%2B-5B6EE1)](https://www.adobe.com/products/bridge.html)
[![MCP](https://img.shields.io/badge/protocol-MCP-555)](docs/ARCHITECTURE.md)
[![Local only](https://img.shields.io/badge/bridge-local%20files-555)](SECURITY.md)

An MCP server that lets AI assistants (Claude Desktop, Claude Code, Cursor, any MCP client) work in **Adobe Bridge**:
browse and find files, look at them, rate, label and keyword photos, edit metadata, rename in batches, export JPEGs and manage collections.

This project is not affiliated with Adobe.

```
AI client ──stdio──> MCP server ──files in ~/.bridge-mcp──> script in Bridge ──> Bridge
```

> **New.** Every tool works in Bridge 2027 (17.0.2) on Windows, but **macOS and older versions are not tested in Bridge**. Metadata changes have no undo,
> so try it on copies of your photos first, and see the [test report](docs/TEST_REPORT.md).

## Install

You need Bridge 2022 or later, Node.js 20.12+ and pnpm.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Bridge-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Bridge-MCP/install.sh | bash
```

You can also install [from source](docs/INSTALLATION.md#from-source).

The installer adds a startup script to Bridge and registers the server with the AI clients it finds. Then:

1. Start or restart Bridge. When it asks whether to enable the new startup script **Bridge MCP**, choose **Yes**.
2. Restart your AI client and ask: *"Check the Bridge status, then list the photos in my Pictures folder."*

The server may use only your Pictures folder. To allow others, set [`ALLOWED_PATHS`](docs/CONFIGURATION.md).

## Tools

| Area | Tools |
|---|---|
| Browse | `bridge_status`, `list_folder`, `find_files`, `browse_folder`, `get_selection`, `select_files`, `refresh_folder` |
| Metadata | `get_metadata`, `set_metadata`, `rate_files`, `edit_keywords`, `rotate_files` |
| Pictures | `get_preview`, `export_jpegs` |
| Files | `create_folder`, `copy_files`, `move_files`, `rename_files`, `delete_files` |
| Collections | `list_collections`, `get_collection`, `create_collection`, `rename_collection`, `add_to_collection`, `remove_from_collection`, `delete_collection` |

Every input is described in [docs/TOOLS.md](docs/TOOLS.md).

## Documentation

- **Start:** [Installation](docs/INSTALLATION.md), [Clients](docs/CLIENTS.md), [Configuration](docs/CONFIGURATION.md), [Examples](docs/EXAMPLES.md), [Troubleshooting](docs/TROUBLESHOOTING.md)
- **Reference:** [Tools](docs/TOOLS.md), [Supported features](docs/SUPPORTED_FEATURES.md), [Limitations](docs/LIMITATIONS.md)
- **Project:** [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [Development](docs/DEVELOPMENT.md), [Testing](docs/TESTING.md), [Test report](docs/TEST_REPORT.md)
- **Community:** [Contributing](CONTRIBUTING.md), [Support](SUPPORT.md), [Report a vulnerability](SECURITY.md)

## License

[MIT](LICENSE)
