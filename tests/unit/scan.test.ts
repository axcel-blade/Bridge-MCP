import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { listEntries, walkFiles } from "../../src/utils/scan.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "scan-"));
  for (const name of ["b", "a", ".hidden", "b/deep"]) mkdirSync(join(dir, name));
  for (const name of ["x10.jpg", "x2.jpg", "Thumbs.db", ".DS_Store", "b/deep/z.jpg", "a/y.jpg", ".hidden/no.jpg"]) writeFileSync(join(dir, name), "");
  symlinkSync(tmpdir(), join(dir, "link"), "junction");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const names = (paths: Iterable<string>) => [...paths].map((p) => relative(dir, p).replaceAll("\\", "/"));

it("lists folders first, then files by name, without links and hidden files", () => {
  expect(names(listEntries(dir).map((e) => e.path))).toEqual(["a", "b", "x2.jpg", "x10.jpg"]);
  expect(() => listEntries(join(dir, "none"))).toThrow(expect.objectContaining({ code: "FILE_NOT_FOUND" }));
});

it("walks subfolders only when asked, and never follows links", () => {
  expect(names(walkFiles(dir, false))).toEqual(["x2.jpg", "x10.jpg"]);
  expect(names(walkFiles(dir, true))).toEqual(["x2.jpg", "x10.jpg", "a/y.jpg", "b/deep/z.jpg"]);
});
