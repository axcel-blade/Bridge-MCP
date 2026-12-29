/**
 * Runs the built server against the real Bridge. Works only in a new folder that it makes from sample pictures,
 * and only with collections that it creates.
 *   pnpm build && pnpm test:e2e <folder with sample pictures>
 * The folder needs at least 3 .jpg files, and can hold a raw photo and other files. The test makes copies and does not change the samples. Bridge must be open.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = resolve(import.meta.dirname, "../..");
const samples = process.argv[2] && resolve(process.argv[2]);
if (!samples) {
  console.error("Usage: pnpm test:e2e <folder with sample pictures>");
  process.exit(2);
}
const work = join(samples, `MCP live test ü ${Date.now()}`);
mkdirSync(work);
const all = readdirSync(samples, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
for (const name of all) copyFileSync(join(samples, name), join(work, name));
const jpgs = all.filter((n) => /\.jpe?g$/i.test(n)).sort();
if (jpgs.length < 3) throw new Error("The sample folder needs at least 3 .jpg files");

const client = new Client({ name: "e2e", version: "0" });
await client.connect(new StdioClientTransport({
  command: process.execPath,
  args: [join(root, "dist/index.js")],
  env: { ...process.env, BRIDGE_ADAPTER: "auto", ALLOWED_PATHS: work, LOG_LEVEL: "error" },
}));

let passed = 0;
let failed = 0;
const used = new Set();
async function raw(name, args = {}) {
  used.add(name);
  const result = await client.callTool({ name, arguments: args });
  const text = result.content[0].text;
  const body = text.startsWith("{") ? JSON.parse(text) : { ok: false, error: { code: "VALIDATION_ERROR", message: text } };
  return { ...body, image: result.content[1] };
}
async function call(name, args) {
  const body = await raw(name, args);
  if (!body.ok) throw new Error(`${name}: ${body.error.code} ${body.error.message}`);
  if (body.source !== "bridge") throw new Error(`${name}: answered by ${body.source}`);
  return body.data;
}
async function check(what, test) {
  const start = Date.now();
  try {
    const result = await test();
    if (result === false) throw new Error("not as expected");
    passed++;
    console.log(`ok      ${what} (${Date.now() - start} ms)`);
  } catch (err) {
    failed++;
    console.log(`FAILED  ${what}: ${err.message}`);
  }
}
const refused = async (code, name, args) => {
  const { ok, error } = await raw(name, args);
  if (ok || error.code !== code) throw new Error(`expected ${code}, got ${ok ? "success" : error.code}`);
};
const equal = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
};
/** The width and height in a JPEG file. */
function jpegSize(file) {
  const d = readFileSync(file);
  if (d[0] !== 0xff || d[1] !== 0xd8) throw new Error("not a JPEG");
  for (let i = 2; i < d.length; i += 2 + d.readUInt16BE(i + 2)) if (d[i + 1] >= 0xc0 && d[i + 1] <= 0xc3) return [d.readUInt16BE(i + 7), d.readUInt16BE(i + 5)];
  throw new Error("no size");
}

const connection = await raw("bridge_status");
if (!connection.ok) {
  await client.close();
  rmSync(work, { recursive: true, force: true });
  console.error(`${connection.error.code}: ${connection.error.message}`);
  process.exit(1);
}

const [a, b, c] = jpgs;
const raw1 = all.find((n) => /\.(nef|cr2|arw|raf|dng)$/i.test(n));
const own = `MCP live test ${Date.now()}`;
const one = async (name) => (await call("get_metadata", { paths: [name] })).done[0];
const names = async (path = "") => (await call("list_folder", { path })).items.map((i) => i.name);
try {
  await check("bridge_status", async () => equal((await call("bridge_status")).allowedFolders, [work]));
  await check("list_folder lists every sample with its size", async () => {
    const { items, total } = await call("list_folder");
    equal(total, all.length);
    const item = items.find((i) => i.name === a);
    equal([item.width, item.height], jpegSize(join(work, a)));
  });
  await check("list_folder in pages", async () => {
    const page = await call("list_folder", { limit: 2, offset: 1 });
    equal([page.items.length, page.nextOffset], [2, all.length > 3 ? 3 : undefined]);
  });
  await check("browse_folder", async () => equal((await call("browse_folder")).folder, work));
  await check("select_files and get_selection", async () => {
    await call("select_files", { paths: [a, c] });
    equal((await call("get_selection")).files.sort(), [join(work, a), join(work, c)].sort());
  });
  await check("resource: selection", async () => JSON.parse((await client.readResource({ uri: "bridge://selection" })).contents[0].text).files.length === 2);

  const texts = { title: "Titel – 日本", description: 'Line one\nLine "two" \\ end', headline: "Head", creator: "Zoë Müller", jobTitle: "Photographer", copyright: "© 2026 Test", credit: "Credit", source: "Source", instructions: "None", city: "Zürich", state: "ZH", country: "Schweiz" };
  await check("set_metadata writes every field", async () => {
    await call("set_metadata", { paths: [a, b], ...texts });
    for (const name of [a, b]) {
      const now = await one(name);
      for (const [key, value] of Object.entries(texts)) equal([key, now[key]], [key, value]);
    }
  });
  await check("the metadata is in the file itself", () => readFileSync(join(work, a)).includes(Buffer.from("Zürich")));
  await check("set_metadata removes a value and keeps others", async () => {
    await call("set_metadata", { paths: [a], city: "" });
    const now = await one(a);
    equal([now.city, now.title], [null, texts.title]);
  });
  await check("rate_files", async () => {
    await call("rate_files", { paths: [a, b], rating: 4, label: "Approved" });
    await call("rate_files", { paths: [b], rating: -1 });
    const [first, second] = [await one(a), await one(b)];
    equal([first.rating, first.label, second.rating, second.label], [4, "Approved", -1, "Approved"]);
  });
  await check("edit_keywords", async () => {
    await call("edit_keywords", { paths: [a, b], add: ["Alpen", "Müller", "sea, sky"] });
    await call("edit_keywords", { paths: [a], add: ["Alpen", "new"], remove: ["Müller"] });
    equal([(await one(a)).keywords, (await one(b)).keywords], [["Alpen", "sea, sky", "new"], ["Alpen", "Müller", "sea, sky"]]);
  });
  await check("find_files by rating, label, keyword, name and extension", async () => {
    const find = async (args) => (await call("find_files", args)).files.map((f) => f.name);
    equal(await find({ minRating: 4 }), [a]);
    equal((await find({ label: "Approved" })).sort(), [a, b].sort());
    equal(await find({ keyword: "müller" }), [b]);
    equal((await find({ extensions: ["JPG"] })).length, jpgs.filter((n) => /\.jpg$/i.test(n)).length);
    equal(await find({ name: c.slice(0, 6).toUpperCase() }), jpgs.filter((n) => n.toUpperCase().includes(c.slice(0, 6).toUpperCase())));
  });
  await check("rate_files clears rating and label", async () => {
    await call("rate_files", { paths: [b], rating: 0, label: "" });
    const now = await one(b);
    equal([now.rating, now.label], [0, null]);
  });
  await check("rotate_files goes all the way round", async () => {
    const seen = [];
    for (let i = 0; i < 4; i++) seen.push((await call("rotate_files", { paths: [b], degrees: 90 })).done[0].rotation);
    equal(seen, [90, 180, -90, 0]);
    equal((await call("rotate_files", { paths: [b], degrees: -90 })).done[0].rotation, -90);
    equal((await call("rotate_files", { paths: [b], degrees: 180 })).done[0].rotation, 90);
  });

  for (const name of all) {
    await check(`get_preview ${name}`, async () => {
      const { image, data, ok, error } = await raw("get_preview", { path: name, size: 500 });
      if (!ok) throw new Error(`${error.code} ${error.message}`);
      const file = join(work, "..", `preview of ${name}.jpg`);
      if (process.env.KEEP_PREVIEWS) writeFileSync(file, Buffer.from(image.data, "base64"));
      return data.width <= 500 && data.height <= 500 && Buffer.from(image.data, "base64").subarray(0, 2).equals(Buffer.from([0xff, 0xd8]));
    });
  }
  await check("export_jpegs scales, rotates and keeps originals", async () => {
    const { done } = await call("export_jpegs", { paths: [a, b], folder: "out", size: 300, suffix: "-web" });
    for (const item of done) equal([item.width, item.height], jpegSize(item.path));
    const [w, h] = jpegSize(join(work, b));
    equal(done[1].width < done[1].height, w > h);
    equal(Math.max(done[0].width, done[0].height), 300);
  });
  await check("export_jpegs refuses to replace files", async () => {
    await refused("FILE_EXISTS", "export_jpegs", { paths: [a], folder: "out", size: 300, suffix: "-web" });
    await refused("FILE_EXISTS", "export_jpegs", { paths: [a], folder: "" });
    await refused("VALIDATION_ERROR", "export_jpegs", { paths: [a], folder: "", overwrite: true });
    await call("export_jpegs", { paths: [a], folder: "out", size: 200, suffix: "-web", overwrite: true });
    equal(Math.max(...jpegSize(join(work, "out", a.replace(/\.jpe?g$/i, "-web.jpg")))), 200);
  });

  await check("create_folder", async () => {
    await call("create_folder", { path: "new/deeper Ordner" });
    return existsSync(join(work, "new", "deeper Ordner"));
  });
  await check("copy_files keeps metadata and never replaces", async () => {
    await call("copy_files", { paths: [a, b], folder: "new" });
    equal((await one(join("new", a))).rating, 4);
    await refused("FILE_EXISTS", "copy_files", { paths: [a], folder: "new" });
  });
  if (raw1) {
    await check(`the .xmp file of the raw photo ${raw1} goes along`, async () => {
      const stem = raw1.replace(/\.[^.]+$/, "");
      const ext = raw1.slice(stem.length);
      await call("rate_files", { paths: [raw1], rating: 2 });
      await call("copy_files", { paths: [raw1], folder: "new" });
      await call("move_files", { paths: [raw1], folder: "new/deeper Ordner" });
      await call("rename_files", { paths: [`new/${raw1}`], pattern: "renamed raw" });
      const there = [`${stem}.xmp`, raw1, `new/${stem}.xmp`, `new/${raw1}`, "new/renamed raw.xmp", `new/renamed raw${ext}`, `new/deeper Ordner/${stem}.xmp`, `new/deeper Ordner/${raw1}`];
      equal(there.map((f) => existsSync(join(work, f))), [false, false, false, false, true, true, true, true]);
      equal((await one(`new/renamed raw${ext}`)).rating, 2);
    });
  }
  await check("rename_files", async () => {
    const paths = [join("new", a), join("new", b)];
    const { preview } = await call("rename_files", { paths, pattern: "Reise {n:3} {name}", start: 9, preview: true });
    const { done } = await call("rename_files", { paths, pattern: "Reise {n:3} {name}", start: 9 });
    equal(done.map((d) => d.path), preview.map((p) => p.path));
    const list = await names("new");
    if (!list.includes(`Reise 009 ${a}`) || !list.includes(`Reise 010 ${b}`)) throw new Error(list.join());
    await refused("VALIDATION_ERROR", "rename_files", { paths: done.map((d) => d.path), pattern: "same" });
    const dated = await call("rename_files", { paths: [done[0].path], pattern: "{date}" });
    return /[\\/]\d{4}-\d\d-\d\d\.jpe?g$/i.test(dated.done[0].path);
  });
  await check("a % in a name is not mistaken for another file", async () => {
    mkdirSync(join(work, "100% ü"));
    const [file, other] = ["100% ü/50%20off.jpg", "100% ü/50 off.jpg"];
    copyFileSync(join(work, a), join(work, file));
    copyFileSync(join(work, c), join(work, other));
    await call("rate_files", { paths: [file], rating: 5 });
    equal([(await one(file)).rating, (await one(other)).rating ?? 0], [5, (await one(c)).rating]);
    await call("copy_files", { paths: [file], folder: "out" });
    await call("get_preview", { path: file });
    await call("export_jpegs", { paths: [file], folder: "100% ü", suffix: "%41" });
    await call("rename_files", { paths: [file], pattern: "{name} 7%25" });
    equal((await names("100% ü")).sort(), ["50 off.jpg", "50%20off 7%25.jpg", "50%20off%41.jpg"]);
    await call("delete_files", { paths: ["100% ü/50%20off 7%25.jpg"], confirm: true });
    equal((await names("100% ü")).sort(), ["50 off.jpg", "50%20off%41.jpg"]);
    return existsSync(join(work, "out", "50%20off.jpg"));
  });
  await check("refresh_folder", async () => equal((await call("refresh_folder", { path: "new" })).folder, join(work, "new")));

  await check("collections", async () => {
    await call("create_collection", { name: own });
    await refused("FILE_EXISTS", "create_collection", { name: own });
    await call("add_to_collection", { name: own, paths: [a, b, c] });
    await call("remove_from_collection", { name: own, paths: [b] });
    await call("rename_collection", { name: own, newName: `${own} ü` });
    equal((await call("get_collection", { name: `${own} ü` })).files.sort(), [join(work, a), join(work, c)].sort());
    const listed = await call("list_collections");
    equal(listed.filter((x) => x.name.startsWith(own)), [{ name: `${own} ü`, type: "collection", files: 2 }]);
    await refused("CONFIRMATION_REQUIRED", "delete_collection", { name: `${own} ü` });
    await call("delete_collection", { name: `${own} ü`, confirm: true });
    await refused("NOT_FOUND", "get_collection", { name: `${own} ü` });
  });
  await check("delete_files", async () => {
    await refused("CONFIRMATION_REQUIRED", "delete_files", { paths: [c] });
    await call("delete_files", { paths: [c], confirm: true });
    return !existsSync(join(work, c));
  });
  await check("files outside the allowed folder are refused", async () => {
    await refused("PATH_NOT_ALLOWED", "get_metadata", { paths: [join(samples, a)] });
    await refused("PATH_NOT_ALLOWED", "copy_files", { paths: [a], folder: samples });
  });
  await check("every tool was used", async () => equal((await client.listTools()).tools.map((t) => t.name).filter((n) => !used.has(n)), []));
} finally {
  for (const name of [own, `${own} ü`]) await raw("delete_collection", { name, confirm: true });
  await client.close();
  if (!process.env.KEEP_FILES) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
