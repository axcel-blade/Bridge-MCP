import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scriptText } from "../../src/bridge/install-script.js";
import { toAscii } from "../../src/bridge/script-adapter.js";

// Runs the script for Bridge with stand-ins for ExtendScript's files and Bridge's timer. What Bridge itself does is tested
// by tests/e2e/live.mjs.

let root: string;
let next: string | undefined;
let context: vm.Context;

class Folder {
  path: string;
  constructor(path: string) {
    this.path = decodeURIComponent(path);
  }
  get exists() {
    return existsSync(this.path) && statSync(this.path).isDirectory();
  }
  get fsName() {
    return this.path;
  }
  create() {
    mkdirSync(this.path, { recursive: true });
    return true;
  }
  getFiles(mask: string) {
    return readdirSync(this.path).filter((n) => n.endsWith(mask.slice(1))).map((n) => new File(join(this.path, n).replaceAll("%", "%25")));
  }
}
class File {
  path: string;
  private text = "";
  private mode = "";
  constructor(path: string) {
    this.path = decodeURIComponent(path);
  }
  get exists() {
    return existsSync(this.path);
  }
  get name() {
    return basename(this.path);
  }
  open(mode: string) {
    this.mode = mode;
    this.text = "";
    return true;
  }
  read() {
    return readFileSync(this.path, "utf8");
  }
  write(text: string) {
    this.text += text;
  }
  close() {
    if (this.mode === "w") writeFileSync(this.path, this.text);
  }
  remove() {
    if (!existsSync(this.path)) return false;
    rmSync(this.path);
    return true;
  }
  rename(name: string) {
    renameSync(this.path, join(dirname(this.path), name));
    return true;
  }
}

/** Runs what Bridge's timer would run next. */
const turn = () => vm.runInContext(next!, context);
const id = (n: number) => `00${n}-abc`;
const send = (n: number, body: unknown) => writeFileSync(join(root, "requests", `${id(n)}.json`), typeof body === "string" ? body : toAscii(JSON.stringify(body)));
const answer = (n: number) => {
  const file = join(root, "responses", `${id(n)}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { ok: boolean; result?: any; error?: { code: string } }) : undefined;
};
const later = () => Date.now() + 60_000;

describe("the script in Bridge", () => {
  beforeEach(() => {
    root = join(mkdtempSync(join(tmpdir(), "jsx-")), "Müller 100%20");
    mkdirSync(root);
    const app = {
      version: "17", locale: "de_DE", documents: [], synchronousMode: false,
      scheduleTask: (code: string, _ms: number, repeat: boolean) => {
        expect(repeat).toBe(false);
        next = code;
        return 1;
      },
      cancelTask: () => true,
    };
    context = vm.createContext({ app, File, Folder, $: {} });
    (context.$ as { global: unknown }).global = context;
    vm.runInContext(scriptText(root), context);
    turn();
  });
  afterEach(() => rmSync(join(root, ".."), { recursive: true, force: true }));

  it("reports that it is alive", () => {
    expect(JSON.parse(readFileSync(join(root, "status.json"), "utf8"))).toMatchObject({ protocol: 1, version: "17" });
  });

  it("runs requests and removes them", () => {
    send(1, { op: "status", args: {}, expiresAt: later() });
    send(2, { op: "create_folder", args: { path: join(root, "Zoë %41 \u2028") }, expiresAt: later() });
    turn();
    expect(answer(1)).toEqual({ ok: true, result: { version: "17", locale: "de_DE", folder: null, selected: 0 } });
    expect(answer(2)).toEqual({ ok: true, result: { path: join(root, "Zoë %41 \u2028") } });
    expect(existsSync(join(root, "Zoë %41 \u2028"))).toBe(true);
    expect(readdirSync(join(root, "requests"))).toEqual([]);
  });

  it("does not run expired requests, unknown operations or code", () => {
    send(1, { op: "create_folder", args: { path: join(root, "no") }, expiresAt: Date.now() - 1 });
    send(2, { op: "eval", args: {}, expiresAt: later() });
    send(3, { op: "toString", args: {}, expiresAt: later() });
    send(4, `(app.version = "changed", {"op":"status","args":{},"expiresAt":${later()}})`);
    turn();
    expect(answer(1)).toBeUndefined();
    expect(existsSync(join(root, "no"))).toBe(false);
    for (const n of [2, 3, 4]) expect(answer(n)?.error?.code).toBe("VALIDATION_ERROR");
    expect((context.app as { version: string }).version).toBe("17");
  });

  it("goes on after an error", () => {
    rmSync(join(root, "requests"), { recursive: true });
    turn();
    mkdirSync(join(root, "requests"));
    send(1, { op: "status", args: {}, expiresAt: later() });
    turn();
    expect(answer(1)?.ok).toBe(true);
  });
});

it("offers exactly the operations that the server knows", () => {
  const known = [...readFileSync(join(import.meta.dirname, "../../src/bridge/adapter.ts"), "utf8").split("interface Operations {")[1]!.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1]);
  const offered = [...scriptText().split("var operations = {")[1]!.split("\n};")[0]!.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
  expect(known.length).toBeGreaterThan(15);
  expect(offered.sort()).toEqual(known.sort());
});
