import { describe, expect, it } from "vitest";
import type { AppAdapter, Operation } from "../../src/bridge/adapter.js";
import { AppBridge } from "../../src/bridge/bridge.js";

const adapter = (run: (op: Operation, args: any) => Promise<unknown>): AppAdapter => ({ source: "mock", run: run as AppAdapter["run"] });

describe("AppBridge", () => {
  it("runs one operation at a time, in order, and continues after a failure", async () => {
    let active = 0;
    const order: string[] = [];
    const bridge = new AppBridge(adapter(async (op) => {
      expect(++active).toBe(1);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      order.push(op);
      if (op === "status") throw new Error("boom");
      return [];
    }), 1000);
    const results = await Promise.allSettled([bridge.run("status", {}), bridge.run("collections", {})]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
    expect(order).toEqual(["status", "collections"]);
  });

  it("splits large batches and joins the results", async () => {
    const sizes: number[] = [];
    const bridge = new AppBridge(adapter(async (_op, { paths }: { paths: string[] }) => {
      sizes.push(paths.length);
      return { done: paths.slice(1).map((path) => ({ path })), failed: [{ path: paths[0], code: "APP_ERROR", message: "x" }] };
    }), 1000);
    const { done, failed } = await bridge.runAll("trash", { paths: Array.from({ length: 45 }, (_, i) => `f${i}`) });
    expect(sizes).toEqual([20, 20, 5]);
    expect(done).toHaveLength(42);
    expect(failed.map((f) => f.path)).toEqual(["f0", "f20", "f40"]);
  });
});
