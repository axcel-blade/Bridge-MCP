import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { ToolError, toToolError } from "../utils/errors.js";
import { TEXT_FIELDS, type AppAdapter, type Batch, type FileMetadata, type ItemInfo, type Moved, type Operation, type Operations, type TextField } from "./adapter.js";

type Handlers = { [O in Operation]: (args: Operations[O]["args"]) => Operations[O]["result"] };
type Meta = Record<TextField, string | null> & { rating: number; label: string | null; rotation: number; keywords: string[] };

/** The smallest JPEG there is: one gray pixel. */
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==",
  "base64",
);

function each<T>(paths: string[], work: (path: string) => T): Batch<T> {
  const out: Batch<T> = { done: [], failed: [] };
  for (const path of paths) {
    try {
      if (!existsSync(path)) throw new ToolError("FILE_NOT_FOUND", `Not found: ${path}`);
      out.done.push(work(path));
    } catch (err) {
      const { code, message } = toToolError(err);
      out.failed.push({ path, code, message });
    }
  }
  return out;
}

/** Stand-in for Bridge, for automated tests. Files are real, but metadata and collections stay in memory. */
export class MockAdapter implements AppAdapter {
  readonly source = "mock";
  private readonly meta = new Map<string, Meta>();
  private readonly collections = new Map<string, string[]>();
  private folder: string | null = null;
  private selected: string[] = [];

  private readonly handlers: Handlers = {
    status: () => ({ version: "0.0.0-mock", locale: "en_US", folder: this.folder, selected: this.selected.length }),
    describe: ({ paths }) => each(paths, (p) => this.describe(p)),
    read_metadata: ({ paths }) => each(paths, (p) => ({ ...this.describe(p), ...this.metaOf(p), camera: {}, colorProfile: null, bitDepth: null }) satisfies FileMetadata),
    update_metadata: (args) =>
      each(args.paths, (path) => {
        const meta = this.metaOf(path);
        if (args.rating !== undefined) meta.rating = args.rating;
        if (args.label !== undefined) meta.label = args.label || null;
        for (const field of TEXT_FIELDS) if (args.fields?.[field] !== undefined) meta[field] = args.fields[field] || null;
        meta.keywords = [...new Set([...meta.keywords.filter((k) => !args.removeKeywords?.includes(k)), ...(args.addKeywords ?? [])])];
        return { path, rating: meta.rating, label: meta.label, keywords: meta.keywords };
      }),
    rotate: ({ paths, degrees }) =>
      each(paths, (path) => {
        const meta = this.metaOf(path);
        const next = (meta.rotation + degrees + 360) % 360;
        meta.rotation = next === 270 ? -90 : next;
        return { path, rotation: meta.rotation };
      }),
    render: ({ target }) => {
      writeFileSync(target, JPEG);
      return { path: target, width: 1, height: 1, size: JPEG.length };
    },
    browse: ({ path }) => {
      this.folder = path;
      this.selected = [];
      return { folder: path };
    },
    select: ({ paths }) => {
      this.selected = [...paths];
      return { folder: this.folder, selected: paths.length };
    },
    selection: () => ({ folder: this.folder, paths: this.selected }),
    refresh: ({ path }) => ({ folder: path }),
    create_folder: ({ path }) => {
      mkdirSync(path, { recursive: true });
      return { path };
    },
    copy: ({ paths, folder }) => each(paths, (p) => this.transfer(p, join(folder, basename(p)), false)),
    move: ({ paths, folder }) => each(paths, (p) => this.transfer(p, join(folder, basename(p)), true)),
    rename: ({ path, name }) => this.transfer(path, join(dirname(path), name), true),
    trash: ({ paths }) =>
      each(paths, (path) => {
        rmSync(path);
        return { path };
      }),
    collections: () => [...this.collections].map(([name, files]) => ({ name, type: "collection", files: files.length })),
    collection_members: ({ name }) => this.collection(name),
    create_collection: ({ name }) => {
      this.needNew(name);
      this.collections.set(name, []);
      return { name };
    },
    rename_collection: ({ name, newName }) => {
      const files = this.collection(name);
      this.needNew(newName);
      this.collections.delete(name);
      this.collections.set(newName, files);
      return { name: newName };
    },
    delete_collection: ({ name }) => {
      this.collection(name);
      this.collections.delete(name);
      return { name };
    },
    change_collection: ({ name, paths, remove }) => {
      const files = this.collection(name).filter((f) => !paths.includes(f));
      this.collections.set(name, remove ? files : [...files, ...paths]);
      return { done: paths.map((path) => ({ path })), failed: [] };
    },
  };

  async run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    return this.handlers[op](args);
  }

  private describe(path: string): ItemInfo {
    const info = statSync(path);
    const base = { path, name: basename(path), modified: info.mtime.toISOString() };
    if (info.isDirectory()) return { ...base, type: "folder" };
    const { rating, label, rotation } = this.metaOf(path);
    return { ...base, type: "file", mimeType: null, size: info.size, rating, label, rotation };
  }

  private metaOf(path: string): Meta {
    let meta = this.meta.get(path);
    if (!meta) {
      const texts = Object.fromEntries(TEXT_FIELDS.map((f) => [f, null])) as Record<TextField, null>;
      this.meta.set(path, (meta = { ...texts, rating: 0, label: null, rotation: 0, keywords: [] }));
    }
    return meta;
  }

  private transfer(from: string, path: string, move: boolean): Moved {
    if (existsSync(path)) throw new ToolError("FILE_EXISTS", `There is already a file ${path}`);
    this.meta.set(path, structuredClone(this.metaOf(from)));
    if (move) renameSync(from, path);
    else copyFileSync(from, path);
    return { from, path };
  }

  private collection(name: string): string[] {
    const files = this.collections.get(name);
    if (!files) throw new ToolError("NOT_FOUND", `There is no collection "${name}". Use list_collections.`);
    return files;
  }

  private needNew(name: string): void {
    if (this.collections.has(name)) throw new ToolError("FILE_EXISTS", `There is already a collection "${name}".`);
  }
}
