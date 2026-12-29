import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { adobeFolders, bridgeVersions, installScript, removeScript, type AdobeFolders } from "../../src/bridge/install-script.js";

let root: string;
let folders: AdobeFolders;
beforeEach(() => {
  root = join(mkdtempSync(join(tmpdir(), "script-")), "Müller home");
  folders = { settings: join(root, "settings"), applications: join(root, "apps") };
});
afterEach(() => rmSync(join(root, ".."), { recursive: true, force: true }));

it("knows where Adobe keeps its settings", () => {
  expect(adobeFolders("darwin", {}, "/Users/a").settings).toBe(join("/Users/a", "Library", "Application Support", "Adobe"));
  expect(adobeFolders("win32", { APPDATA: "R", ProgramFiles: "P" }, "H")).toEqual({ settings: join("R", "Adobe"), applications: join("P", "Adobe") });
});

it("finds versions that are installed or have settings, from 2022", () => {
  expect(bridgeVersions(folders)).toEqual([]);
  for (const name of ["Bridge 2026", "Bridge 2021", "Bridge CC 2019", "Bridge 2027 Beta"]) mkdirSync(join(folders.settings, name), { recursive: true });
  for (const name of ["Adobe Bridge 2027", "Adobe Bridge 2026", "Adobe Photoshop 2027"]) mkdirSync(join(folders.applications, name), { recursive: true });
  expect(bridgeVersions(folders)).toEqual(["2026", "2027"]);
});

it("installs the script with the exchange folder in it, and removes only its own file", () => {
  mkdirSync(join(folders.applications, "Adobe Bridge 2027"), { recursive: true });
  const [file] = installScript(folders, "C:\\Users\\Müller $& home\\.bridge-mcp");
  expect(file).toBe(join(folders.settings, "Bridge 2027", "Startup Scripts", "bridge-mcp.jsx"));
  const text = readFileSync(file!, "utf8");
  expect(text).toContain('var ROOT = "C:/Users/M\\u00fcller $& home/.bridge-mcp";');
  expect(text).not.toContain("@BRIDGE_FOLDER@");
  expect(removeScript(folders)).toEqual([file]);
  expect(existsSync(file!)).toBe(false);
  expect(existsSync(join(file!, ".."))).toBe(true);
  expect(removeScript(folders)).toEqual([]);
});
