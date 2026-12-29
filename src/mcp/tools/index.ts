import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerBrowseTools } from "./browse.js";
import { registerCollectionTools } from "./collections.js";
import { registerFileTools } from "./files.js";
import { registerMetadataTools } from "./metadata.js";
import type { ToolContext } from "./registry.js";

export function registerTools(server: McpServer, ctx: ToolContext): void {
  registerBrowseTools(server, ctx);
  registerMetadataTools(server, ctx);
  registerFileTools(server, ctx);
  registerCollectionTools(server, ctx);
}
