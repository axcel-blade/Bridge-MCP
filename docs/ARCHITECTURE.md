# Architecture

```
AI client ──stdio──> MCP server ──> queue ──> adapter ──files──> startup script ──> Bridge
```

A tool call is checked against its schema and the allowed folders, turned into one or more operations, and run one at a time. Large
batches are split into requests of 20 files, so no single request takes long.

## Connection to Bridge

Bridge runs ExtendScript files from its `Startup Scripts` folder, which is its documented way to extend it. `install-script` copies
`bridge-scripts/bridge-mcp.jsx` there and writes the path of the exchange folder into it. Server and script exchange files in `~/.bridge-mcp/bridge`:

| File | Written by | Purpose |
|---|---|---|
| `status.json` | Script, every 2 seconds | Shows that the script runs, and its protocol version |
| `requests/<id>.json` | Server | One operation with its arguments and an expiry time |
| `responses/<id>.json` | Script | The result or an error |

- The script looks for requests every 100 ms. Each look plans the next one: a repeating task that short would keep the timers of other scripts from running.
- Files are written under another name and renamed, so neither side reads half a file.
- The script deletes a request before it runs it. After a timeout the server deletes the request too. If that works, nothing has run
  (`BRIDGE_TIMEOUT`). If the script was faster, the result is not known (`OUTCOME_UNKNOWN`).
- Requests are parsed only when they are pure JSON, and only operations in the script's own list run.
- After most changes the script reads the result back, because Bridge often does not report a failure.

The exchange folder is not in `AppData`, because Windows gives apps from the Microsoft Store their own copy of that folder.

## Code

| Path | Purpose |
|---|---|
| `src/index.ts` | Command line entry: the server, `install-script` and `remove-script` |
| `src/server.ts` | Builds the MCP server |
| `src/bridge/adapter.ts` | The operations the server may run, and the adapter interface |
| `src/bridge/script-adapter.ts` | Connection to the script in Bridge |
| `src/bridge/install-script.ts` | Finds Bridge versions, and installs or removes the script |
| `src/bridge/mock-adapter.ts` | Simulated Bridge for tests |
| `src/bridge/bridge.ts` | Queue and batches |
| `src/mcp/` | Tools, resources and prompts |
| `src/schemas/` | Inputs shared by several tools |
| `src/config/` | Settings from the environment and `.env` |
| `src/utils/` | Errors, logging, the folder allowlist, folder scans and file names |
| `bridge-scripts/` | The script that runs inside Bridge |

## Results

A successful call returns `ok`, `tool`, `source` (`bridge` or `mock`), `data` and `warnings`. A failed call returns `ok: false` and an
`error` with a `code` from `src/utils/errors.ts` and a `message`. When some files of a batch fail, `data` has the lists `done` and `failed`.
Logs go to stderr and `logs/`, because stdout carries the protocol.
