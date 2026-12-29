import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { call, connect } from "../helpers/client.js";

describe("server", () => {
  let client: Client;
  let root: string;
  let dir: string;

  beforeEach(async () => {
    root = realpathSync.native(mkdtempSync(join(tmpdir(), "bridge-mcp-")));
    dir = join(root, "Müller Bilder");
    mkdirSync(join(dir, "sub"), { recursive: true });
    for (const name of ["a.jpg", "b.jpg", "c.png", "sub/d.jpg"]) writeFileSync(join(dir, name), name);
    writeFileSync(join(root, "secret.jpg"), "");
    client = await connect({ ALLOWED_PATHS: dir });
  });
  afterEach(async () => {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  });

  const fails = async (code: string, tool: string, args: Record<string, unknown>) => expect((await call(client, tool, args)).error?.code, tool).toBe(code);
  const names = (items: { path: string }[]) => items.map((i) => i.path.slice(dir.length + 1).replaceAll("\\", "/"));

  it("describes and annotates every tool", async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(26);
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.annotations?.readOnlyHint, tool.name).toBeTypeOf("boolean");
    }
  });

  it("lists and finds files", async () => {
    const list = await call(client, "list_folder", { limit: 2 });
    expect(list).toMatchObject({ ok: true, source: "mock", data: { total: 4, nextOffset: 2 } });
    expect(names(list.data.items)).toEqual(["sub", "a.jpg"]);
    await call(client, "rate_files", { paths: ["a.jpg", "sub/d.jpg"], rating: 4, label: "Select" });
    await call(client, "edit_keywords", { paths: ["a.jpg"], add: ["Alps"] });
    const find = async (args: Record<string, unknown>) => names((await call(client, "find_files", args)).data.files);
    expect(await find({ minRating: 3 })).toEqual(["a.jpg", "sub/d.jpg"]);
    expect(await find({ minRating: 3, recursive: false })).toEqual(["a.jpg"]);
    expect(await find({ keyword: "ALPS", label: "Select", extensions: [".JPG"] })).toEqual(["a.jpg"]);
    expect((await call(client, "find_files", { limit: 1 })).data).toMatchObject({ complete: false, checked: 4 });
  });

  it("changes metadata and nothing else", async () => {
    await call(client, "set_metadata", { paths: ["a.jpg"], title: "T", city: "Zürich" });
    await call(client, "set_metadata", { paths: ["a.jpg"], city: "" });
    await call(client, "edit_keywords", { paths: ["a.jpg"], add: ["x", "y"] });
    await call(client, "edit_keywords", { paths: ["a.jpg"], remove: ["x"] });
    await call(client, "rotate_files", { paths: ["a.jpg"], degrees: -90 });
    expect((await call(client, "get_metadata", { paths: ["a.jpg"] })).data.done[0]).toMatchObject({ title: "T", city: null, keywords: ["y"], rotation: -90, rating: 0 });
    await fails("VALIDATION_ERROR", "set_metadata", { paths: ["a.jpg"] });
    await fails("VALIDATION_ERROR", "rate_files", { paths: ["a.jpg"] });
    await fails("VALIDATION_ERROR", "edit_keywords", { paths: ["a.jpg"], add: ["x"], remove: ["x"] });
  });

  it("copies, moves, renames and deletes files without replacing any", async () => {
    await call(client, "create_folder", { path: "new/deep" });
    await call(client, "copy_files", { paths: ["a.jpg"], folder: "new" });
    await fails("FILE_EXISTS", "copy_files", { paths: ["a.jpg"], folder: "new" });
    const partly = await call(client, "move_files", { paths: ["a.jpg", "b.jpg"], folder: "new" });
    expect(partly.data).toMatchObject({ done: [{ path: join(dir, "new", "b.jpg") }], failed: [{ code: "FILE_EXISTS" }] });

    const args = { paths: ["new/a.jpg", "new/b.jpg"], pattern: "Trip {n:2}" };
    expect(names((await call(client, "rename_files", { ...args, preview: true })).data.preview)).toEqual(["new/Trip 01.jpg", "new/Trip 02.jpg"]);
    expect(existsSync(join(dir, "new", "a.jpg"))).toBe(true);
    await fails("VALIDATION_ERROR", "rename_files", { ...args, pattern: "same" });
    await fails("FILE_EXISTS", "rename_files", { paths: ["new/a.jpg"], pattern: "b" });
    await call(client, "rename_files", args);
    expect(readdirSync(join(dir, "new")).sort()).toEqual(["Trip 01.jpg", "Trip 02.jpg", "deep"]);

    await fails("CONFIRMATION_REQUIRED", "delete_files", { paths: ["c.png"] });
    await fails("VALIDATION_ERROR", "delete_files", { paths: ["sub"], confirm: true });
    await call(client, "delete_files", { paths: ["c.png"], confirm: true });
    expect(existsSync(join(dir, "c.png"))).toBe(false);
  });

  it("shows and exports pictures", async () => {
    const result = await client.callTool({ name: "get_preview", arguments: { path: "a.jpg" } });
    expect((result.content as { type: string; mimeType?: string }[])[1]).toMatchObject({ type: "image", mimeType: "image/jpeg" });
    expect((await call(client, "export_jpegs", { paths: ["a.jpg", "b.jpg"], folder: "out", suffix: "-web" })).data.done).toHaveLength(2);
    expect(readdirSync(join(dir, "out"))).toEqual(["a-web.jpg", "b-web.jpg"]);
    await fails("FILE_EXISTS", "export_jpegs", { paths: ["a.jpg"], folder: "out", suffix: "-web" });
    await fails("VALIDATION_ERROR", "export_jpegs", { paths: ["a.jpg"], folder: "", overwrite: true });
    writeFileSync(join(dir, "sub", "a.png"), "");
    await fails("VALIDATION_ERROR", "export_jpegs", { paths: ["a.jpg", "sub/a.png"], folder: "out" });
  });

  it("selects files in one folder", async () => {
    await call(client, "select_files", { paths: ["a.jpg", "c.png"] });
    expect((await call(client, "get_selection")).data).toEqual({ folder: expect.any(String), files: [join(dir, "a.jpg"), join(dir, "c.png")] });
    await fails("VALIDATION_ERROR", "select_files", { paths: ["a.jpg", "sub/d.jpg"] });
  });

  it("manages collections", async () => {
    await call(client, "create_collection", { name: "Best" });
    await fails("FILE_EXISTS", "create_collection", { name: "Best" });
    await call(client, "add_to_collection", { name: "Best", paths: ["a.jpg", "b.jpg"] });
    await call(client, "remove_from_collection", { name: "Best", paths: ["b.jpg"] });
    await call(client, "rename_collection", { name: "Best", newName: "Top" });
    expect((await call(client, "get_collection", { name: "Top" })).data.files).toEqual([join(dir, "a.jpg")]);
    await fails("CONFIRMATION_REQUIRED", "delete_collection", { name: "Top" });
    await call(client, "delete_collection", { name: "Top", confirm: true });
    expect((await call(client, "list_collections")).data).toEqual([]);
    await fails("NOT_FOUND", "get_collection", { name: "Top" });
  });

  it("refuses files outside the allowed folder in every tool that takes a path", async () => {
    const outside = join(root, "secret.jpg");
    for (const [tool, args] of Object.entries({
      list_folder: { path: root }, find_files: { path: root }, browse_folder: { path: root }, refresh_folder: { path: root }, create_folder: { path: join(root, "x") },
      select_files: { paths: [outside] }, get_metadata: { paths: [outside] }, set_metadata: { paths: [outside], title: "x" }, rate_files: { paths: [outside], rating: 1 },
      edit_keywords: { paths: [outside], add: ["x"] }, rotate_files: { paths: [outside], degrees: 90 }, get_preview: { path: outside }, export_jpegs: { paths: [outside], folder: "out" },
      copy_files: { paths: [outside], folder: "sub" }, move_files: { paths: ["a.jpg"], folder: root }, rename_files: { paths: [outside], pattern: "x" },
      delete_files: { paths: [outside], confirm: true }, add_to_collection: { name: "x", paths: [outside] }, remove_from_collection: { name: "x", paths: [outside] },
    })) await fails("PATH_NOT_ALLOWED", tool, args);
    await fails("PATH_NOT_ALLOWED", "export_jpegs", { paths: ["a.jpg"], folder: root });
  });

  it("serves resources and prompts", async () => {
    const { contents } = await client.readResource({ uri: "bridge://selection" });
    expect(JSON.parse((contents[0] as { text: string }).text)).toMatchObject({ source: "mock", files: [] });
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(["keyword_photos"]);
  });
});
