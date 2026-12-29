import { readdirSync } from "node:fs";
import { join } from "node:path";
import { ToolError } from "./errors.js";

export interface Entry {
  path: string;
  type: "file" | "folder";
}

const HIDDEN = /^(?:\.|desktop\.ini$|thumbs\.db$)/i;
const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Files and folders in a folder, sorted by name. Links are left out, because they can lead outside the allowed folders. */
export function listEntries(folder: string): Entry[] {
  let entries;
  try {
    entries = readdirSync(folder, { withFileTypes: true });
  } catch (err) {
    throw new ToolError("FILE_NOT_FOUND", `Cannot read the folder ${folder}: ${(err as Error).message}`);
  }
  return entries
    .filter((e) => (e.isFile() || e.isDirectory()) && !HIDDEN.test(e.name))
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || byName.compare(a.name, b.name))
    .map((e) => ({ path: join(folder, e.name), type: e.isDirectory() ? "folder" : "file" }));
}

/** Every file below a folder, one at a time, so a caller can stop early. Subfolders that cannot be read are skipped. */
export function* walkFiles(folder: string, recursive: boolean): Generator<string> {
  const folders: string[] = [];
  for (const entry of listEntries(folder)) {
    if (entry.type === "file") yield entry.path;
    else folders.push(entry.path);
  }
  if (!recursive) return;
  for (const sub of folders) {
    try {
      yield* walkFiles(sub, true);
    } catch (err) {
      if (!(err instanceof ToolError)) throw err;
    }
  }
}
