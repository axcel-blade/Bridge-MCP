import { basename, extname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ItemInfo } from "../../bridge/adapter.js";
import { files, folder, keyword } from "../../schemas/common.js";
import { ToolError } from "../../utils/errors.js";
import { listEntries, walkFiles } from "../../utils/scan.js";
import { defineTool, existingFiles, existingFolder, onlyAllowed, READ_ONLY, WRITE, type ToolContext } from "./registry.js";

/** Return before common MCP client timeouts. */
const SEARCH_MS = 40_000;
const SELECT_MS = 10_000;
const CHUNK = 20;

export function registerBrowseTools(server: McpServer, ctx: ToolContext): void {
  defineTool(server, ctx, {
    name: "bridge_status",
    title: "Bridge status",
    description: "Check the connection to Adobe Bridge. Returns its version, the folder it shows, the number of selected files and the folders this server may use.",
    input: {},
    annotations: READ_ONLY,
    handler: async () => {
      const status = await ctx.bridge.run("status", {});
      const shown = status.folder && ctx.paths.allows(status.folder) ? status.folder : null;
      return { ...status, folder: shown, allowedFolders: ctx.paths.allowedRoots };
    },
  });

  defineTool(server, ctx, {
    name: "list_folder",
    title: "List folder",
    description: "List the files and folders in a folder with rating, label, rotation, size in pixels and dates. Folders come first, then files by name. Links and hidden files are left out.",
    input: {
      path: folder.default(""),
      offset: z.number().int().min(0).default(0).describe("Entries to skip"),
      limit: z.number().int().min(1).max(200).default(50).describe("Most entries to return"),
    },
    annotations: READ_ONLY,
    handler: async ({ path, offset, limit }) => {
      const full = existingFolder(ctx, path);
      const entries = listEntries(full);
      const page = entries.slice(offset, offset + limit);
      const { done, failed } = await ctx.bridge.runAll("describe", { paths: page.map((e) => e.path) });
      const next = offset + limit < entries.length ? offset + limit : undefined;
      return { folder: full, total: entries.length, items: done, nextOffset: next, ...(failed.length && { failed }) };
    },
  });

  defineTool(server, ctx, {
    name: "find_files",
    title: "Find files",
    description:
      "Find files in a folder and its subfolders by name, extension, rating, label or keyword. All conditions must match. " +
      "Stops after 40 seconds or `limit` results; `complete` says whether everything was searched.",
    input: {
      path: folder.default(""),
      name: z.string().min(1).max(200).optional().describe("Text in the file name, ignoring case"),
      extensions: z.array(z.string().regex(/^\.?[A-Za-z0-9]{1,10}$/)).min(1).max(30).optional().describe('Such as ["jpg", "psd"]'),
      minRating: z.number().int().min(1).max(5).optional().describe("Lowest number of stars"),
      label: z.string().min(1).max(100).optional().describe("Exact label text"),
      keyword: keyword.optional().describe("Exact keyword, ignoring case"),
      recursive: z.boolean().default(true).describe("Search subfolders too"),
      limit: z.number().int().min(1).max(200).default(50).describe("Most files to return"),
    },
    annotations: READ_ONLY,
    handler: async (args) => {
      const root = existingFolder(ctx, args.path);
      const wanted = args.extensions?.map((e) => `.${e.replace(/^\./, "").toLowerCase()}`);
      const text = args.name?.toLowerCase();
      const key = args.keyword?.toLowerCase();
      const deadline = Date.now() + SEARCH_MS;
      const found: ItemInfo[] = [];
      let checked = 0;
      let complete = true;
      let batch: string[] = [];

      const check = async () => {
        if (!batch.length) return;
        const { done } = await ctx.bridge.run(key ? "read_metadata" : "describe", { paths: batch });
        checked += batch.length;
        batch = [];
        for (const item of done as (ItemInfo & { keywords?: string[] })[]) {
          if (args.minRating && (item.rating ?? 0) < args.minRating) continue;
          if (args.label && item.label !== args.label) continue;
          if (key && !item.keywords?.some((k) => k.toLowerCase() === key)) continue;
          const { path, name, type, modified, mimeType, size, rating, label, rotation, width, height, taken } = item;
          found.push({ path, name, type, modified, mimeType, size, rating, label, rotation, width, height, taken });
        }
      };
      for (const file of walkFiles(root, args.recursive)) {
        if (found.length >= args.limit || Date.now() > deadline) {
          complete = false;
          break;
        }
        if (wanted && !wanted.includes(extname(file).toLowerCase())) continue;
        if (text && !basename(file).toLowerCase().includes(text)) continue;
        batch.push(file);
        if (batch.length === CHUNK) await check();
      }
      if (complete) await check();
      if (found.length > args.limit) complete = false;
      return { folder: root, files: found.slice(0, args.limit), checked, complete };
    },
  });

  defineTool(server, ctx, {
    name: "browse_folder",
    title: "Browse folder",
    description: "Show a folder in the Bridge window.",
    input: { path: folder.default("") },
    annotations: WRITE,
    handler: async ({ path }) => ctx.bridge.run("browse", { path: existingFolder(ctx, path) }),
  });

  defineTool(server, ctx, {
    name: "get_selection",
    title: "Get selection",
    description: "List the files the user selected in Bridge, and the folder that is shown. Files outside the allowed folders are only counted.",
    input: {},
    annotations: READ_ONLY,
    handler: async () => {
      const { folder: shown, paths } = await ctx.bridge.run("selection", {});
      return { folder: shown && ctx.paths.allows(shown) ? shown : null, ...onlyAllowed(ctx, paths) };
    },
  });

  defineTool(server, ctx, {
    name: "select_files",
    title: "Select files",
    description: "Show a folder in the Bridge window and select files in it. All files must be in the same folder.",
    input: { paths: files },
    annotations: WRITE,
    handler: async (args) => {
      const paths = existingFiles(ctx, args.paths);
      const [parent, ...others] = new Set(paths.map((p) => p.slice(0, p.length - basename(p).length)));
      if (others.length) throw new ToolError("VALIDATION_ERROR", "The files are in different folders. Bridge can select files only in the folder it shows.");
      await ctx.bridge.run("browse", { path: parent! });
      // Bridge fills its window in the background.
      const deadline = Date.now() + SELECT_MS;
      for (;;) {
        await sleep(300);
        const result = await ctx.bridge.run("select", { paths });
        if (result.selected === paths.length) return result;
        if (Date.now() > deadline) throw new ToolError("APP_ERROR", `Bridge selected ${result.selected} of ${paths.length} files. A filter in Bridge may hide the others.`);
      }
    },
  });

  defineTool(server, ctx, {
    name: "refresh_folder",
    title: "Refresh folder",
    description: "Discard Bridge's cached thumbnails and metadata of a folder and read it again. Files are not changed.",
    input: { path: folder.default("") },
    annotations: WRITE,
    handler: async ({ path }) => ctx.bridge.run("refresh", { path: existingFolder(ctx, path) }),
  });
}
