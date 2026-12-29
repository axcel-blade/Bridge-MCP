import { z } from "zod";

export const confirm = z.boolean().default(false).describe("Must be true. Ask the user first");
export const folder = z.string().max(1000).describe("Folder path. Relative paths start at the first allowed folder");
export const file = z.string().min(1).max(1000).describe("File path. Relative paths start at the first allowed folder");
export const files = z.array(z.string().min(1).max(1000)).min(1).max(200).describe("File paths. Relative paths start at the first allowed folder");
export const keyword = z.string().trim().min(1).max(200);
export const rating = z.number().int().min(-1).max(5);
/** Bridge keeps a collection as a file with its name, so characters that file names cannot hold do not work. */
export const collectionName = z.string().trim().min(1).max(100).regex(/^[^\\/:*?"<>|\p{Cc}]+$/u, 'Collection names cannot hold \\ / : * ? " < > |').refine((n) => !n.endsWith("."), "Collection names cannot end with a dot");
