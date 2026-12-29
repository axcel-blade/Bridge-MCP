import type { ErrorCode } from "../utils/errors.js";

/**
 * Everything the server may ask Bridge to do. `bridge-scripts/bridge-mcp.jsx` runs these and nothing else.
 * Never add an operation that runs code sent by the client.
 */
export interface Operations {
  status: { args: Empty; result: { version: string; locale: string; folder: string | null; selected: number } };
  describe: { args: Paths; result: Batch<ItemInfo> };
  read_metadata: { args: Paths; result: Batch<FileMetadata> };
  update_metadata: { args: Paths & MetadataChanges; result: Batch<{ path: string; rating: number; label: string | null; keywords: string[] }> };
  rotate: { args: Paths & { degrees: number }; result: Batch<{ path: string; rotation: number }> };
  /** Writes a JPEG to `target`. */
  render: { args: { path: string; target: string; size: number; quality: number }; result: { path: string; width: number; height: number; size: number } };
  browse: { args: { path: string }; result: { folder: string | null } };
  select: { args: Paths; result: { folder: string | null; selected: number } };
  selection: { args: Empty; result: { folder: string | null; paths: string[] } };
  refresh: { args: { path: string }; result: { folder: string } };
  create_folder: { args: { path: string }; result: { path: string } };
  copy: { args: Paths & { folder: string }; result: Batch<Moved> };
  move: { args: Paths & { folder: string }; result: Batch<Moved> };
  rename: { args: { path: string; name: string }; result: Moved };
  /** Moves files to the Recycle Bin or Trash. */
  trash: { args: Paths; result: Batch<{ path: string }> };
  collections: { args: Empty; result: { name: string; type: "collection" | "smart collection"; files?: number }[] };
  collection_members: { args: { name: string }; result: string[] };
  create_collection: { args: { name: string }; result: { name: string } };
  rename_collection: { args: { name: string; newName: string }; result: { name: string } };
  delete_collection: { args: { name: string }; result: { name: string } };
  change_collection: { args: Paths & { name: string; remove: boolean }; result: Batch<{ path: string }> };
}

type Empty = Record<string, never>;
interface Paths {
  paths: string[];
}

export type Operation = keyof Operations;

export interface Failure {
  path: string;
  code: ErrorCode;
  message: string;
}

/** The result of an operation on several files. One failing file does not stop the others. */
export interface Batch<T> {
  done: T[];
  failed: Failure[];
}

export interface Moved {
  from: string;
  path: string;
}

export interface ItemInfo {
  path: string;
  name: string;
  type: "file" | "folder";
  modified: string | null;
  mimeType?: string | null;
  size?: number;
  /** 1 to 5, 0 for none, -1 for rejected. */
  rating?: number;
  label?: string | null;
  rotation?: number;
  width?: number;
  height?: number;
  /** When a photo was taken, if the file says so. */
  taken?: string;
}

export const TEXT_FIELDS = ["title", "description", "headline", "creator", "jobTitle", "copyright", "credit", "source", "instructions", "city", "state", "country"] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export interface MetadataChanges {
  rating?: number;
  /** An empty text removes the label. */
  label?: string;
  /** An empty text removes the value. */
  fields?: Partial<Record<TextField, string>>;
  addKeywords?: string[];
  removeKeywords?: string[];
}

export type FileMetadata = ItemInfo &
  Record<TextField, string | null> & { keywords: string[]; camera: Record<string, string | undefined>; colorProfile: string | null; bitDepth: string | number | null };

/** One way to reach Bridge. */
export interface AppAdapter {
  readonly source: "bridge" | "mock";
  run<O extends Operation>(op: O, args: Operations[O]["args"], timeoutMs: number): Promise<Operations[O]["result"]>;
}
