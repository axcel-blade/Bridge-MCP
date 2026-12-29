# Testing

`pnpm test` runs everything that does not need Bridge:

| Folder | What it covers |
|---|---|
| `tests/unit/` | Settings, batches, file names, folder scans, the file exchange, the script's loop, and the installers |
| `tests/integration/` | Tools, resources and prompts, from an MCP client to the mock |
| `tests/security/` | The folder allowlist |

## In Bridge

The mock cannot show how Bridge behaves, so test every new or changed tool in the real application too. Put a few sample pictures in a folder of
their own: at least 3 `.jpg` files, and if possible a raw photo and a video. Install the script and start Bridge, then run:

```powershell
pnpm build
pnpm test:e2e "C:\path\to\samples"
```

It takes about 20 seconds. The test works on copies in a new subfolder, changes the folder that Bridge shows, creates and deletes its own collections, and
moves two copies to the Recycle Bin. Set `KEEP_PREVIEWS=1` to save the previews and look at them. Write the results in [TEST_REPORT.md](TEST_REPORT.md).
