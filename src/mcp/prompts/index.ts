import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "keyword_photos",
    { title: "Describe and keyword photos", description: "Look at the photos in a folder and suggest titles and keywords", argsSchema: { folder: z.string().describe("Folder with the photos") } },
    ({ folder }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Check bridge_status, then list the photos in this folder: ${folder}\n` +
              "Look at each one with get_preview and read its metadata. Suggest a title, a one-sentence description and 5 to 10 keywords for each, in a table. " +
              "Do not name people you do not know. Wait for my OK before you write anything with set_metadata and edit_keywords.",
          },
        },
      ],
    }),
  );
}
