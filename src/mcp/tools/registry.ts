import { statSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { z, ZodRawShape } from "zod";
import type { Batch } from "../../bridge/adapter.js";
import type { AppBridge } from "../../bridge/bridge.js";
import type { AppConfig } from "../../config/index.js";
import { ToolError, toToolError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import type { PathPolicy } from "../../utils/paths.js";

export interface ToolContext {
  bridge: AppBridge;
  config: AppConfig;
  paths: PathPolicy;
}

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
export const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
export const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

/** A result with a picture for the client to look at. */
export class WithImage {
  constructor(
    readonly data: unknown,
    readonly jpeg: Buffer,
  ) {}
}

const text = (body: unknown) => ({ type: "text" as const, text: JSON.stringify(body, null, 2) });

/** Register a tool. Results always name their source, and failures come back as typed errors. */
export function defineTool<S extends ZodRawShape>(
  server: McpServer,
  ctx: ToolContext,
  def: {
    name: string;
    title: string;
    description: string;
    input: S;
    annotations: ToolAnnotations;
    handler: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>;
  },
): void {
  const { name, title, description, annotations } = def;
  const run = async (args: z.objectOutputType<S, z.ZodTypeAny>): Promise<CallToolResult> => {
    try {
      const result = await def.handler(args);
      const warnings = ctx.bridge.source === "mock" ? ["MOCK: Bridge was not used. This result is simulated."] : [];
      const body = text({ ok: true, tool: name, source: ctx.bridge.source, data: result instanceof WithImage ? result.data : result, warnings });
      if (!(result instanceof WithImage)) return { content: [body] };
      return { content: [body, { type: "image", mimeType: "image/jpeg", data: result.jpeg.toString("base64") }] };
    } catch (err) {
      const error = toToolError(err);
      logger.warn("tool error", { tool: name, code: error.code, message: error.message });
      return { isError: true, content: [text({ ok: false, tool: name, error: error.toJSON() })] };
    }
  };
  server.registerTool(name, { title, description, inputSchema: def.input, annotations }, run as never);
}

export function requireConfirm(confirmed: boolean, what: string): void {
  if (!confirmed) throw new ToolError("CONFIRMATION_REQUIRED", `${what} Ask the user, then call again with confirm: true.`);
}

/** Existing files inside the allowed folders, without duplicates. */
export function existingFiles(ctx: ToolContext, paths: string[]): string[] {
  return [
    ...new Set(
      paths.map((path) => {
        const full = ctx.paths.resolve(path, { mustExist: true });
        if (!statSync(full).isFile()) throw new ToolError("VALIDATION_ERROR", `This is a folder, not a file: ${full}`);
        return full;
      }),
    ),
  ];
}

export function existingFolder(ctx: ToolContext, path: string): string {
  const full = ctx.paths.resolve(path || ".", { mustExist: true });
  if (!statSync(full).isDirectory()) throw new ToolError("VALIDATION_ERROR", `This is a file, not a folder: ${full}`);
  return full;
}

/** Leaves out files outside the allowed folders, and says how many there were. */
export function onlyAllowed(ctx: ToolContext, paths: string[]): { files: string[]; outsideAllowedFolders?: number } {
  const files = paths.filter((path) => ctx.paths.allows(path));
  return files.length === paths.length ? { files } : { files, outsideAllowedFolders: paths.length - files.length };
}

/** An error when nothing worked, so that a client does not take it for success. */
export function someDone<T>(batch: Batch<T>): { done: T[]; failed?: Batch<T>["failed"] } {
  const [first] = batch.failed;
  if (first && !batch.done.length) throw new ToolError(first.code, first.message, batch.failed.length > 1 ? { failed: batch.failed } : undefined);
  return batch.failed.length ? batch : { done: batch.done };
}
