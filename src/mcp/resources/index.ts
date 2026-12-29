import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { onlyAllowed, type ToolContext } from "../tools/registry.js";

export function registerResources(server: McpServer, ctx: ToolContext): void {
  server.registerResource(
    "selection",
    "bridge://selection",
    { title: "Selected files", description: "The files selected in Bridge", mimeType: "application/json" },
    async (uri) => {
      const { paths } = await ctx.bridge.run("selection", {});
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ source: ctx.bridge.source, ...onlyAllowed(ctx, paths) }, null, 2) }] };
    },
  );
}
