import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ToolError, type ErrorCode } from "../utils/errors.js";
import type { AppAdapter, Operation, Operations } from "./adapter.js";

export const PROTOCOL = 1;
const POLL_MS = 25;
/** The script reports every 2 seconds. Work in Bridge can hold it up. */
const ALIVE_MS = 15_000;
const LEFTOVER_MS = 60 * 60 * 1000;

/** Where server and script exchange files. Not in AppData: Windows gives Store apps their own copy of it. */
export const EXCHANGE_FOLDER = join(homedir(), ".bridge-mcp", "bridge");

interface Answer {
  ok: boolean;
  result?: unknown;
  error?: { code: ErrorCode; message: string };
}

/** Runs operations through the startup script in Bridge (bridge-scripts/bridge-mcp.jsx), by exchanging files with it. */
export class ScriptAdapter implements AppAdapter {
  readonly source = "bridge";
  private readonly requests: string;
  private readonly responses: string;

  constructor(
    private readonly root = EXCHANGE_FOLDER,
    private readonly startWaitMs = 3000,
  ) {
    this.requests = join(root, "requests");
    this.responses = join(root, "responses");
  }

  async run<O extends Operation>(op: O, args: Operations[O]["args"], timeoutMs: number): Promise<Operations[O]["result"]> {
    this.prepare();
    const deadline = Date.now() + timeoutMs;
    await this.needScript(Math.min(deadline, Date.now() + this.startWaitMs));

    // The script runs requests in name order.
    const id = `${Date.now().toString(16).padStart(12, "0")}-${randomUUID()}`;
    const request = join(this.requests, `${id}.json`);
    const response = join(this.responses, `${id}.json`);
    // Renamed when complete, so the script never sees half a file.
    await writeFile(`${request}.tmp`, toAscii(JSON.stringify({ op, args, expiresAt: deadline })), { encoding: "utf8", mode: 0o600 });
    await rename(`${request}.tmp`, request);

    while (Date.now() < deadline) {
      const text = await readIfReady(response);
      if (text !== undefined) {
        await rm(response, { force: true });
        const answer = JSON.parse(text) as Answer;
        if (answer.ok) return answer.result as Operations[O]["result"];
        throw new ToolError(answer.error?.code ?? "APP_ERROR", answer.error?.message ?? "Unknown error");
      }
      await sleep(POLL_MS);
    }

    // Deleting the request withdraws it. If that fails, the script has already taken it.
    const withdrawn = await rm(request).then(() => true, () => false);
    if (withdrawn) {
      throw new ToolError("BRIDGE_TIMEOUT", `Bridge did not start "${op}" within ${timeoutMs / 1000} s, and nothing was changed. A dialog is probably open in Bridge: ask the user to close it.`);
    }
    throw new ToolError("OUTCOME_UNKNOWN", `"${op}" started but did not finish within ${timeoutMs / 1000} s. It may still finish: check the files before trying again.`);
  }

  private prepare(): void {
    for (const dir of [this.requests, this.responses]) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const name of readdirSync(dir)) {
        const file = join(dir, name);
        const info = statSync(file, { throwIfNoEntry: false });
        if (info && Date.now() - info.mtimeMs > LEFTOVER_MS) rmSync(file, { force: true });
      }
    }
  }

  private async needScript(until: number): Promise<void> {
    for (;;) {
      const status = this.status();
      if (status && Date.now() - status.time < ALIVE_MS) {
        if (status.protocol === PROTOCOL) return;
        throw new ToolError("BRIDGE_UNAVAILABLE", "The script in Bridge belongs to another version of this server. Run the install-script command again and restart Bridge.");
      }
      if (Date.now() > until) {
        throw new ToolError(
          "APP_NOT_RUNNING",
          "The Bridge MCP script is not answering. Ask the user to start Adobe Bridge and close any dialog in it. If Bridge is open, check that Bridge MCP is on in Preferences > Startup Scripts, or install the script (docs/INSTALLATION.md).",
        );
      }
      await sleep(200);
    }
  }

  private status(): { protocol: number; time: number } | undefined {
    try {
      return JSON.parse(readFileSync(join(this.root, "status.json"), "utf8")) as { protocol: number; time: number };
    } catch {
      return undefined;
    }
  }
}

/** ExtendScript evaluates the text, and characters such as U+2028 are not allowed in its strings. */
export const toAscii = (json: string) => json.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

async function readIfReady(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (err) {
    // Windows reports EBUSY or EPERM while the script is still renaming the file.
    if (["ENOENT", "EBUSY", "EPERM", "EACCES"].includes((err as NodeJS.ErrnoException).code ?? "")) return undefined;
    throw err;
  }
}
