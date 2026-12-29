# Troubleshooting

Run `scripts\diagnostics.ps1` (macOS: `bash scripts/diagnostics.sh`) first. It checks Bridge, the script and the connection. For more detail, set
`LOG_LEVEL=debug` and read the newest file in `logs/`.

| Problem | What to do |
|---|---|
| The client does not list the server | Use full paths in its config, check that `dist/index.js` exists, and restart the client |
| `APP_NOT_RUNNING` | Start Bridge and close any dialog in it. Check that **Bridge MCP** is on in **Preferences > Startup Scripts**, or [install the script](INSTALLATION.md#set-up-bridge). |
| `BRIDGE_UNAVAILABLE` | The script is from another version. Run `node dist/index.js install-script` and restart Bridge. |
| `BRIDGE_TIMEOUT` | Bridge did not start the work, and nothing was changed. Look for an open dialog, or raise `BRIDGE_TIMEOUT_MS`. |
| `OUTCOME_UNKNOWN` | The work started but did not finish in time. Check the files before trying again. |
| `PATH_NOT_ALLOWED` | Add the folder to `ALLOWED_PATHS` ([CONFIGURATION.md](CONFIGURATION.md)) |
| `NOT_SUPPORTED` | Bridge cannot do this with that kind of file |
| Files or ratings look out of date | Use `refresh_folder` |
| `select_files` selects too few files | Clear the filter in Bridge |
| Results say `MOCK` | Remove `BRIDGE_ADAPTER=mock` from the client's `env` and from `.env` |
