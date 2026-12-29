# Test report

- **Date:** 2026-12-29
- **Environment:** Windows 11 Pro, Adobe Bridge 2027 (17.0.2), Node.js 26.3.1

## Automated checks

| Check | Result |
|---|---|
| Type check, lint and build | Pass |
| 63 tests against a simulated Bridge ([TESTING.md](TESTING.md)) | Pass |

## In Bridge

`tests/e2e/live.mjs` ran through the built server against the real Bridge: **all 32 checks passed, and every tool was used.** It reads changes back from
Bridge, from the disk, or both. The folder with the samples had a space and an `ü` in its name. The previews were also looked at: photos, a
raw photo, a picture with transparent parts, a rotated photo and a video frame were right.

Sample files:

| File | Source | License |
|---|---|---|
| The Earth seen from Apollo 17 | NASA, Wikimedia Commons | Public domain |
| Fronalpstock big | Hannes Röst, Wikimedia Commons | CC BY-SA 3.0 |
| Hopetoun falls | Diliff, Wikimedia Commons | CC BY-SA 3.0 |
| PNG transparency demonstration 1 | Wikimedia Commons | CC BY-SA 3.0 |
| [Sintel trailer, 480p](https://download.blender.org/durian/trailer/) | © Blender Foundation | CC BY 3.0 |
| `iss030e122639.NEF`, a photo from the International Space Station | NASA, from the tests of [rawpy](https://github.com/letmaik/rawpy) | Public domain, as a NASA photo |

## Problems found in Bridge and fixed

| Problem | Now |
|---|---|
| Bridge answered before it had read a file, with the wrong type and a rating of 0 | Reads wait for Bridge |
| Rotating a rotated picture turned it too far | Turns by the angle asked for |
| Renaming did nothing and reported no error | Works, and is checked |
| Each `browse_folder` opened another tab | Uses the open tab |
| Bridge's own command to rename a collection lost files | The collection is copied, checked and then deleted |
| Exported PNG files held JPEG data | Only JPEG is offered |
| The timer of the script kept other scripts' timers from running | Other timers run |

A file named `50%20off.jpg` next to `50 off.jpg` is also part of the live test, because ExtendScript decodes such names.

## Not tested

- Bridge on macOS. CI runs the installer and the simulated tests there.
- Bridge 2022 to 2026.
- Photoshop, Illustrator and PDF files, network drives and cloud folders.
- Folders with thousands of files.
