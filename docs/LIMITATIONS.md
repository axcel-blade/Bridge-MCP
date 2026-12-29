# Limitations

These come from Bridge and its scripting:

- Bridge must be open. While it shows a dialog, the script cannot answer.
- There is no undo for metadata, ratings, keywords and rotation. Deleted files are in the Recycle Bin or Trash.
- Pictures are exported only as JPEG. Transparent parts are filled with white, and raw photos and videos look as Bridge previews them.
- Bridge can select files only in the folder it shows.
- Smart collections are listed by name only.
- Bridge stopped answering once in testing, probably because of a damaged raw photo (an empty file named `.nef`). If that happens, restart Bridge.

These are limits of this project:

- **macOS is not tested in Bridge.** CI runs the server, its simulated tests and the installer there.
- **Bridge 2022 to 2026 are not tested.** Older versions are not supported.
- Folders cannot be moved, renamed or deleted.
- `find_files` stops after 40 seconds. Search a smaller folder if `complete` is false.
- The Output workspace, export presets and Adobe Stock are not supported.
- The server uses stdio only, so clients that need a web address cannot connect.

What has been tested in Bridge is in [TEST_REPORT.md](TEST_REPORT.md).
