import { basename, extname } from "node:path";
import { ToolError } from "./errors.js";

/** Windows reserves these characters, names and endings. macOS files should work on Windows too. */
export function checkFileName(name: string): string {
  if (!name || name.length > 240 || /[\\/:*?"<>|\p{Cc}]/u.test(name) || /[. ]$/.test(name) || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name)) {
    throw new ToolError("VALIDATION_ERROR", `Not a usable file name: "${name}"`);
  }
  return name;
}

/**
 * New name for one file of a batch. {name} is the old name without extension, {n} or {n:3} the number (with that many
 * digits), {date} the day the photo was taken or changed. The extension always stays.
 */
export function newName(path: string, pattern: string, n: number, date: string | null): string {
  const extension = extname(path);
  const stem = pattern.replace(/\{([^{}]*)\}/g, (_, token: string) => {
    if (token === "name") return basename(path, extension);
    if (token === "date") return date?.slice(0, 10) ?? "undated";
    const digits = /^n(?::([1-9]))?$/.exec(token);
    if (digits) return String(n).padStart(Number(digits[1] ?? 1), "0");
    throw new ToolError("VALIDATION_ERROR", `Unknown part {${token}} in the pattern. Use {name}, {n}, {n:3} or {date}.`);
  });
  return checkFileName(stem + extension);
}
