import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { tmpdir } from "node:os";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Failure, Moved } from "../../bridge/adapter.js";
import { confirm, file, files, folder } from "../../schemas/common.js";
import { ToolError, toToolError } from "../../utils/errors.js";
import { newName } from "../../utils/names.js";
import { defineTool, DESTRUCTIVE, existingFiles, existingFolder, READ_ONLY, requireConfirm, someDone, WithImage, WRITE, type ToolContext } from "./registry.js";

export function registerFileTools(server: McpServer, ctx: ToolContext): void {
  defineTool(server, ctx, {
    name: "get_preview",
    title: "Get preview",
    description: "Look at a file as Bridge shows it: photos, raw photos, Photoshop and Illustrator files, PDFs and videos (one frame). Returns a JPEG picture.",
    input: { path: file, size: z.number().int().min(64).max(1600).default(800).describe("Longest side in pixels") },
    annotations: READ_ONLY,
    handler: async ({ path, size }) => {
      const [full] = existingFiles(ctx, [path]);
      const target = join(tmpdir(), `bridge-mcp-${randomUUID()}.jpg`);
      try {
        const { width, height } = await ctx.bridge.run("render", { path: full!, target, size, quality: 80 });
        return new WithImage({ path: full, width, height }, await readFile(target));
      } finally {
        await rm(target, { force: true });
      }
    },
  });

  defineTool(server, ctx, {
    name: "export_jpegs",
    title: "Export JPEGs",
    description: "Save JPEG copies of files in another folder, scaled to a longest side. Rotation is applied. Smaller pictures are not enlarged, and transparent parts are filled. The originals do not change.",
    input: {
      paths: files.max(50),
      folder,
      size: z.number().int().min(16).max(16000).default(2048).describe("Longest side in pixels"),
      quality: z.number().int().min(1).max(100).default(85).describe("JPEG quality"),
      suffix: z.string().max(50).default("").describe('Added to the file name, such as "-web"'),
      overwrite: z.boolean().default(false).describe("Replace files that exist"),
    },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      const sources = existingFiles(ctx, args.paths);
      const planned = new Map<string, string>();
      for (const source of sources) {
        const name = newName(`${basename(source, extname(source))}.jpg`, `{name}${args.suffix.replace(/[{}]/g, "_")}`, 1, null);
        const target = ctx.paths.resolveOutput(join(args.folder || ".", name), { overwrite: args.overwrite });
        if (sources.some((s) => same(s, target))) throw new ToolError("VALIDATION_ERROR", `This would replace an original: ${target}. Use another folder or a suffix.`);
        if (planned.has(target.toLowerCase())) throw new ToolError("VALIDATION_ERROR", `Two of the files would become ${target}. Export them to different folders.`);
        planned.set(target.toLowerCase(), target);
      }
      const targets = [...planned.values()];
      const done: unknown[] = [];
      const failed: Failure[] = [];
      for (const [i, source] of sources.entries()) {
        try {
          const target = targets[i]!;
          if (args.overwrite) await rm(target, { force: true });
          done.push({ from: source, ...(await ctx.bridge.run("render", { path: source, target, size: args.size, quality: args.quality })) });
        } catch (err) {
          const { code, message } = toToolError(err);
          failed.push({ path: source, code, message });
          // Nothing else can work when Bridge does not answer.
          if (["APP_NOT_RUNNING", "BRIDGE_TIMEOUT", "OUTCOME_UNKNOWN"].includes(code)) break;
        }
      }
      return someDone({ done, failed });
    },
  });

  defineTool(server, ctx, {
    name: "create_folder",
    title: "Create folder",
    description: "Create a folder, with its parent folders if needed. Nothing happens if it exists.",
    input: { path: folder.min(1) },
    annotations: WRITE,
    handler: async ({ path }) => {
      const full = ctx.paths.resolve(path);
      mkdirSync(dirname(full), { recursive: true });
      return ctx.bridge.run("create_folder", { path: full });
    },
  });

  const transfer = (op: "copy" | "move", title: string, description: string) =>
    defineTool(server, ctx, {
      name: `${op}_files`,
      title,
      description,
      input: { paths: files, folder: folder.describe("Existing folder to put the files in") },
      annotations: WRITE,
      handler: async (args) => someDone(await ctx.bridge.runAll(op, { paths: existingFiles(ctx, args.paths), folder: existingFolder(ctx, args.folder) })),
    });
  transfer("copy", "Copy files", "Copy files to a folder. The .xmp file of a raw photo goes along. Files that exist there are never replaced.");
  transfer("move", "Move files", "Move files to a folder. The .xmp file of a raw photo goes along. Files that exist there are never replaced.");

  defineTool(server, ctx, {
    name: "rename_files",
    title: "Rename files",
    description: "Rename files with a pattern. Extensions stay, and the .xmp file of a raw photo goes along. Use preview: true to see the new names first. Files are numbered in the order given.",
    input: {
      paths: files,
      pattern: z.string().min(1).max(200).describe('Such as "Rome-{date}-{n:3}". {name} old name, {n} number, {n:3} number with 3 digits, {date} day taken or changed'),
      start: z.number().int().min(0).default(1).describe("First number"),
      preview: z.boolean().default(false).describe("Only return the new names"),
    },
    annotations: WRITE,
    handler: async (args) => {
      const paths = existingFiles(ctx, args.paths);
      const dates = new Map<string, string | null>();
      if (args.pattern.includes("{date}")) {
        const { done } = await ctx.bridge.runAll("describe", { paths });
        for (const item of done) dates.set(item.path, item.taken ?? item.modified);
      }
      const plan = paths.map((path, i) => ({ from: path, name: newName(path, args.pattern, args.start + i, dates.get(path) ?? null) }));
      const taken = new Set<string>();
      for (const { from, name } of plan) {
        const target = join(dirname(from), name);
        if (taken.has(target.toLowerCase())) throw new ToolError("VALIDATION_ERROR", `Two files would be named ${target}. Add {n} or {name} to the pattern.`);
        taken.add(target.toLowerCase());
        if (existsSync(target) && !same(target, from)) throw new ToolError("FILE_EXISTS", `There is already a file ${target}. Nothing was renamed.`);
      }
      if (args.preview) return { preview: plan.map(({ from, name }) => ({ from, path: join(dirname(from), name) })) };
      const done: Moved[] = [];
      const failed: Failure[] = [];
      for (const { from, name } of plan) {
        try {
          done.push(basename(from) === name ? { from, path: from } : await ctx.bridge.run("rename", { path: from, name }));
        } catch (err) {
          const { code, message } = toToolError(err);
          failed.push({ path: from, code, message });
          if (["APP_NOT_RUNNING", "BRIDGE_TIMEOUT", "OUTCOME_UNKNOWN"].includes(code)) break;
        }
      }
      return someDone({ done, failed });
    },
  });

  defineTool(server, ctx, {
    name: "delete_files",
    title: "Delete files",
    description: "Move files to the Recycle Bin (Windows) or Trash (macOS). Folders cannot be deleted.",
    input: { paths: files, confirm },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      const paths = existingFiles(ctx, args.paths);
      requireConfirm(args.confirm, `This moves ${paths.length} file(s) to the Recycle Bin or Trash.`);
      return someDone(await ctx.bridge.runAll("trash", { paths }));
    },
  });
}

/** Windows and macOS usually ignore capital letters in paths. */
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
