# Security

Tool inputs come from an AI model, which may have read untrusted content, such as the metadata of a photo. The server therefore limits what any call can do.

- It runs a fixed list of operations (`src/bridge/adapter.ts`). No tool runs code or shell commands from the client, and the script in Bridge
  has its own list. It evaluates a request only after checking that it is pure JSON.
- Every input is checked against a schema.
- Files can be read and written only inside `ALLOWED_PATHS`. Paths that leave it through `..`, links or network shares are refused.
  Selected files and collection members outside it are counted, but not named.
- Copying, moving and renaming never replace a file. `export_jpegs` does so only with `overwrite: true`, and never replaces an original.
- `delete_files` and `delete_collection` need `confirm: true`. The AI client sets it, so let the client ask you before it runs such a tool.
  Deleted files go to the Recycle Bin or Trash.
- The server uses stdio and opens no network port. It talks to Bridge through files in `~/.bridge-mcp` in your user folder. Other programs that run as you
  could write there too, but they can already change your files.
- Bridge asks you before it runs the script for the first time.
- Results from the mock are labelled as simulated.

To report a vulnerability, follow the [security policy](../SECURITY.md).
