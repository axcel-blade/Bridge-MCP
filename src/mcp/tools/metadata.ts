import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { TextField } from "../../bridge/adapter.js";
import { files, keyword, rating } from "../../schemas/common.js";
import { ToolError } from "../../utils/errors.js";
import { DESTRUCTIVE, defineTool, existingFiles, READ_ONLY, someDone, WRITE, type ToolContext } from "./registry.js";

const text = (what: string) => z.string().max(5000).optional().describe(what);
const textFields = {
  title: text("Title"),
  description: text("Description or caption"),
  headline: text("Headline"),
  creator: text("Creator or photographer"),
  jobTitle: text("The creator's job title"),
  copyright: text("Copyright notice"),
  credit: text("Credit line"),
  source: text("Source"),
  instructions: text("Instructions"),
  city: text("City"),
  state: text("State or province"),
  country: text("Country"),
} satisfies Record<TextField, z.ZodTypeAny>;

export function registerMetadataTools(server: McpServer, ctx: ToolContext): void {
  defineTool(server, ctx, {
    name: "get_metadata",
    title: "Get metadata",
    description: "Read the metadata of files: title, description, creator, copyright, location, keywords, rating, label, camera settings, size and color profile.",
    input: { paths: files.max(50) },
    annotations: READ_ONLY,
    handler: async ({ paths }) => someDone(await ctx.bridge.runAll("read_metadata", { paths: existingFiles(ctx, paths) })),
  });

  defineTool(server, ctx, {
    name: "set_metadata",
    title: "Set metadata",
    description: "Write descriptive metadata to files. Only the values you give change, and an empty text removes a value. Bridge has no undo for this, so read the old values first if they matter.",
    input: { paths: files, ...textFields },
    annotations: DESTRUCTIVE,
    handler: async ({ paths, ...fields }) => {
      if (!Object.values(fields).some((v) => v !== undefined)) throw new ToolError("VALIDATION_ERROR", "Give at least one value to write.");
      return someDone(await ctx.bridge.runAll("update_metadata", { paths: existingFiles(ctx, paths), fields }));
    },
  });

  defineTool(server, ctx, {
    name: "rate_files",
    title: "Rate and label files",
    description: "Set the star rating and the label of files.",
    input: {
      paths: files,
      rating: rating.optional().describe("1 to 5 stars, 0 for none, -1 for rejected"),
      label: z.string().max(100).optional().describe('Label text. Bridge colors its own ones: "Select", "Second", "Approved", "Review", "To Do". An empty text removes the label'),
    },
    annotations: WRITE,
    handler: async (args) => {
      if (args.rating === undefined && args.label === undefined) throw new ToolError("VALIDATION_ERROR", "Give a rating, a label or both.");
      return someDone(await ctx.bridge.runAll("update_metadata", { paths: existingFiles(ctx, args.paths), rating: args.rating, label: args.label }));
    },
  });

  defineTool(server, ctx, {
    name: "edit_keywords",
    title: "Edit keywords",
    description: "Add keywords to files, remove keywords from them, or both. Other keywords stay.",
    input: {
      paths: files,
      add: z.array(keyword).max(100).default([]).describe("Keywords to add"),
      remove: z.array(keyword).max(100).default([]).describe("Keywords to remove. Capital letters matter"),
    },
    annotations: WRITE,
    handler: async ({ paths, add, remove }) => {
      if (!add.length && !remove.length) throw new ToolError("VALIDATION_ERROR", "Give keywords to add or remove.");
      if (add.some((k) => remove.includes(k))) throw new ToolError("VALIDATION_ERROR", "The same keyword is in add and remove.");
      return someDone(await ctx.bridge.runAll("update_metadata", { paths: existingFiles(ctx, paths), addKeywords: add, removeKeywords: remove }));
    },
  });

  defineTool(server, ctx, {
    name: "rotate_files",
    title: "Rotate files",
    description: "Rotate pictures as Bridge does: it changes the orientation in the metadata, not the pixels, so it loses no quality.",
    input: { paths: files, degrees: z.union([z.literal(90), z.literal(180), z.literal(-90)]).describe("90 is clockwise") },
    annotations: WRITE,
    handler: async ({ paths, degrees }) => someDone(await ctx.bridge.runAll("rotate", { paths: existingFiles(ctx, paths), degrees })),
  });
}
