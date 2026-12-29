# Development

```powershell
pnpm install
```

| Command | Purpose |
|---|---|
| `pnpm dev` | Run the server from source, with reload |
| `pnpm build` | Compile `src/` to `dist/` |
| `pnpm typecheck`, `pnpm lint` | Static checks |
| `pnpm test` | All tests that do not need Bridge |
| `pnpm test:e2e <folder>` | Live test in the real Bridge ([TESTING.md](TESTING.md)) |
| `pnpm docs:tools` | Regenerate [TOOLS.md](TOOLS.md). CI fails if it is out of date. |
| `pnpm pack:release` | Build the release ZIP in `release/`. Run `pnpm build` first. |
| `pnpm smoke` | Check that the built server starts |
| `pnpm --dir site install`, then `pnpm --dir site dev` | Run the install site |

The folders are described in [ARCHITECTURE.md](ARCHITECTURE.md#code).

## Adding a tool

1. Add the operation to `Operations` in `src/bridge/adapter.ts`. TypeScript then asks for it in the mock.
2. Implement it in `bridge-scripts/bridge-mcp.jsx` and in `mock-adapter.ts`. A unit test checks that both lists match.
3. Add the tool with `defineTool` in `src/mcp/tools/`. Pick `READ_ONLY`, `WRITE` or `DESTRUCTIVE`. Pass file paths through
   `existingFiles`, `existingFolder` or `ctx.paths`, and call `requireConfirm` before anything that loses work.
4. Add a test to `tests/integration/` and a check to `tests/e2e/live.mjs`, and run it in Bridge.
5. Run `pnpm docs:tools`, add the tool to the README table, and update `CHANGELOG.md`.

## Writing code for Bridge

The script runs as ExtendScript, which is ES3. After a change run `node dist/index.js install-script` and restart Bridge. Things to know:

- Make paths into objects with `toFile` and `toFolder`. ExtendScript decodes `%20` in a path, which would name another file.
- Escape `/` inside brackets in regular expressions, and put brackets around mixed `&&` and `||`.
- `app.synchronousMode` must be on while thumbnails are read. Otherwise Bridge answers before it has read the file. `runRequest` turns it on.
- Setting `thumbnail.rotation` turns the picture by that much more.
- Bridge ignores a new `thumbnail.name` until `thumbnail.core.item` was read.
- `app.renameCollection` loses files, and `BitmapData.exportTo` writes JPEG data whatever the file is called.
- Read every change back. Bridge often does nothing and reports no error.
