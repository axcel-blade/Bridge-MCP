import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { PROJECT_ROOT } from "../config/index.js";
import { EXCHANGE_FOLDER, toAscii } from "./script-adapter.js";

export const SCRIPT_NAME = "bridge-mcp.jsx";
const OLDEST = 2022;

/** Folders that hold Adobe's settings and applications. */
export interface AdobeFolders {
  settings: string;
  applications: string;
}

export function adobeFolders(platform = process.platform, env = process.env, home = homedir()): AdobeFolders {
  return platform === "darwin"
    ? { settings: join(home, "Library", "Application Support", "Adobe"), applications: "/Applications" }
    : { settings: join(env.APPDATA ?? join(home, "AppData", "Roaming"), "Adobe"), applications: join(env.ProgramFiles ?? "C:\\Program Files", "Adobe") };
}

const list = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

/** Bridge versions that are installed or have been started, such as "2027". */
export function bridgeVersions(folders: AdobeFolders): string[] {
  const found = new Set<string>();
  for (const name of [...list(folders.settings), ...list(folders.applications)]) {
    const year = /^(?:Adobe )?Bridge (20\d\d)$/.exec(name)?.[1];
    if (year && Number(year) >= OLDEST) found.add(year);
  }
  return [...found].sort();
}

const target = (folders: AdobeFolders, version: string) => join(folders.settings, `Bridge ${version}`, "Startup Scripts", SCRIPT_NAME);

/** The script, with the folder it exchanges files in. */
export function scriptText(exchange = EXCHANGE_FOLDER): string {
  const source = readFileSync(join(PROJECT_ROOT, "bridge-scripts", SCRIPT_NAME), "utf8");
  return source.replace('"@BRIDGE_FOLDER@"', () => toAscii(JSON.stringify(exchange.replaceAll("\\", "/"))));
}

/** Copies the script to the startup folder of every Bridge version. Returns the files. */
export function installScript(folders = adobeFolders(), exchange = EXCHANGE_FOLDER): string[] {
  return bridgeVersions(folders).map((version) => {
    const file = target(folders, version);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, scriptText(exchange));
    return file;
  });
}

export function removeScript(folders = adobeFolders()): string[] {
  const files = bridgeVersions(folders).map((version) => target(folders, version)).filter((file) => existsSync(file));
  for (const file of files) rmSync(file);
  return files;
}

/** "install-script" and "remove-script" on the command line. Returns the text to show. */
export function scriptCommand(command: string | undefined): string | undefined {
  if (command === "remove-script") {
    const removed = removeScript();
    return removed.length ? `Removed:\n${removed.map((f) => `  ${f}`).join("\n")}\nRestart Bridge.` : "The script was not installed.";
  }
  if (command !== "install-script") return undefined;
  const files = installScript();
  if (!files.length) return `Adobe Bridge ${OLDEST} or later was not found on this computer. Install it, then run install-script again.`;
  mkdirSync(EXCHANGE_FOLDER, { recursive: true, mode: 0o700 });
  return [
    "Installed the script for Bridge:",
    ...files.map((f) => `  ${f}`),
    "Start Bridge, or restart it if it is open. If Bridge asks whether to enable Bridge MCP, choose Yes.",
  ].join("\n");
}
