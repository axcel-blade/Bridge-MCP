import type { AppAdapter, Batch, Operation, Operations } from "./adapter.js";

/** Files per request. A request blocks Bridge while it runs, so large batches are split. */
const CHUNK = 20;

type BatchOperation = { [O in Operation]: Operations[O]["result"] extends Batch<unknown> ? O : never }[Operation];

/** Runs operations one at a time. */
export class AppBridge {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly adapter: AppAdapter,
    private readonly timeoutMs: number,
  ) {}

  get source(): AppAdapter["source"] {
    return this.adapter.source;
  }

  run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    const result = this.queue.then(() => this.adapter.run(op, args, this.timeoutMs));
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Runs an operation on any number of files, in several requests. */
  async runAll<O extends BatchOperation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    const all: Batch<unknown> = { done: [], failed: [] };
    for (let i = 0; i < args.paths.length; i += CHUNK) {
      const part = (await this.run(op, { ...args, paths: args.paths.slice(i, i + CHUNK) })) as Batch<unknown>;
      all.done.push(...part.done);
      all.failed.push(...part.failed);
    }
    return all as Operations[O]["result"];
  }
}
