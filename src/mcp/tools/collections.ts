import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { collectionName, confirm, files } from "../../schemas/common.js";
import { defineTool, DESTRUCTIVE, existingFiles, onlyAllowed, READ_ONLY, requireConfirm, someDone, WRITE, type ToolContext } from "./registry.js";

export function registerCollectionTools(server: McpServer, ctx: ToolContext): void {
  defineTool(server, ctx, {
    name: "list_collections",
    title: "List collections",
    description: "List the collections in Bridge with their number of files. Smart collections are listed by name only.",
    input: {},
    annotations: READ_ONLY,
    handler: () => ctx.bridge.run("collections", {}),
  });

  defineTool(server, ctx, {
    name: "get_collection",
    title: "Get collection",
    description: "List the files in a collection. Files outside the allowed folders are only counted.",
    input: { name: collectionName },
    annotations: READ_ONLY,
    handler: async ({ name }) => ({ name, ...onlyAllowed(ctx, await ctx.bridge.run("collection_members", { name })) }),
  });

  defineTool(server, ctx, {
    name: "create_collection",
    title: "Create collection",
    description: "Create an empty collection in Bridge.",
    input: { name: collectionName },
    annotations: WRITE,
    handler: (args) => ctx.bridge.run("create_collection", args),
  });

  defineTool(server, ctx, {
    name: "rename_collection",
    title: "Rename collection",
    description: "Rename a collection.",
    input: { name: collectionName, newName: collectionName },
    annotations: WRITE,
    handler: (args) => ctx.bridge.run("rename_collection", args),
  });

  defineTool(server, ctx, {
    name: "add_to_collection",
    title: "Add to collection",
    description: "Add files to a collection. The files stay where they are.",
    input: { name: collectionName, paths: files },
    annotations: WRITE,
    handler: async ({ name, paths }) => someDone(await ctx.bridge.runAll("change_collection", { name, paths: existingFiles(ctx, paths), remove: false })),
  });

  defineTool(server, ctx, {
    name: "remove_from_collection",
    title: "Remove from collection",
    description: "Remove files from a collection. The files themselves are not deleted.",
    input: { name: collectionName, paths: files },
    annotations: WRITE,
    handler: async ({ name, paths }) =>
      someDone(await ctx.bridge.runAll("change_collection", { name, paths: paths.map((p) => ctx.paths.resolve(p)), remove: true })),
  });

  defineTool(server, ctx, {
    name: "delete_collection",
    title: "Delete collection",
    description: "Delete a collection. The files in it are not deleted.",
    input: { name: collectionName, confirm },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      requireConfirm(args.confirm, `This deletes the collection "${args.name}", but not its files.`);
      return ctx.bridge.run("delete_collection", { name: args.name });
    },
  });
}
