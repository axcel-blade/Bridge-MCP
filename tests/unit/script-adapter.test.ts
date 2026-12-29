import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PROTOCOL, ScriptAdapter, toAscii } from "../../src/bridge/script-adapter.js";

let root: string;
let timer: NodeJS.Timeout | undefined;
beforeEach(() => (root = mkdtempSync(join(tmpdir(), "exchange-"))));
afterEach(() => {
  clearInterval(timer);
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
});

const alive = (protocol = PROTOCOL, time = Date.now()) => writeFileSync(join(root, "status.json"), JSON.stringify({ protocol, time }));
const requests = () => (existsSync(join(root, "requests")) ? readdirSync(join(root, "requests")).filter((f) => f.endsWith(".json")) : []);

/** Plays the part of the script in Bridge. */
function answerWith(answer: (request: { op: string; args: unknown; expiresAt: number }) => object | undefined) {
  timer = setInterval(() => {
    for (const name of requests()) {
      const text = readFileSync(join(root, "requests", name), "utf8");
      rmSync(join(root, "requests", name));
      const body = answer(JSON.parse(text));
      if (!body) continue;
      writeFileSync(join(root, "responses", `${name}.tmp`), JSON.stringify(body));
      renameSync(join(root, "responses", `${name}.tmp`), join(root, "responses", name));
    }
  }, 5);
}

describe("ScriptAdapter", () => {
  it("sends a request and returns the answer", async () => {
    alive();
    let seen: unknown;
    answerWith((request) => {
      seen = request;
      return { ok: true, result: { path: "ü" } };
    });
    expect(await new ScriptAdapter(root).run("create_folder", { path: "Müller" }, 2000)).toEqual({ path: "ü" });
    expect(seen).toMatchObject({ op: "create_folder", args: { path: "Müller" } });
    expect(readdirSync(join(root, "responses"))).toEqual([]);
  });

  it("passes on errors from Bridge", async () => {
    alive();
    answerWith(() => ({ ok: false, error: { code: "FILE_NOT_FOUND", message: "gone" } }));
    await expect(new ScriptAdapter(root).run("status", {}, 2000)).rejects.toMatchObject({ code: "FILE_NOT_FOUND", message: "gone" });
  });

  it("says when Bridge is not running, without leaving a request behind", async () => {
    alive(PROTOCOL, Date.now() - 60_000);
    await expect(new ScriptAdapter(root, 50).run("status", {}, 2000)).rejects.toMatchObject({ code: "APP_NOT_RUNNING" });
    expect(requests()).toEqual([]);
  });

  it("refuses a script of another version", async () => {
    alive(PROTOCOL + 1);
    await expect(new ScriptAdapter(root).run("status", {}, 2000)).rejects.toMatchObject({ code: "BRIDGE_UNAVAILABLE" });
  });

  it("withdraws a request that was not started", async () => {
    alive();
    await expect(new ScriptAdapter(root).run("status", {}, 100)).rejects.toMatchObject({ code: "BRIDGE_TIMEOUT" });
    expect(requests()).toEqual([]);
  });

  it("says that the outcome is unknown when the request was started", async () => {
    alive();
    answerWith(() => undefined);
    await expect(new ScriptAdapter(root).run("status", {}, 200)).rejects.toMatchObject({ code: "OUTCOME_UNKNOWN" });
  });

  it("deletes leftovers after an hour", async () => {
    alive();
    mkdirSync(join(root, "responses"));
    for (const [name, age] of [["old.json", 7200], ["new.json", 60]] as const) {
      writeFileSync(join(root, "responses", name), "{}");
      const time = Date.now() / 1000 - age;
      utimesSync(join(root, "responses", name), time, time);
    }
    answerWith(() => ({ ok: true, result: null }));
    await new ScriptAdapter(root).run("status", {}, 2000);
    expect(readdirSync(join(root, "responses"))).toEqual(["new.json"]);
  });
});

it("writes characters that ExtendScript cannot read as escapes", () => {
  const value = { a: "ü\u2028\u007f日" };
  expect(toAscii(JSON.stringify(value))).toMatch(/^[\x20-\x7e]+$/);
  expect(JSON.parse(toAscii(JSON.stringify(value)))).toEqual(value);
});
