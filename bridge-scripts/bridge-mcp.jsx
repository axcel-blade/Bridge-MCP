// Bridge MCP. Runs inside Adobe Bridge as a startup script, takes requests from the Bridge MCP server through
// files in ~/.bridge-mcp/bridge, and runs only the operations listed in `operations` below.
// ExtendScript is ES3: no JSON, no Array.prototype.indexOf, no trailing commas, and mixed && and || need brackets.
/*
@@@START_XML@@@
<?xml version="1.0" encoding="UTF-8"?>
<ScriptInfo xmlns:dc="http://purl.org/dc/elements/1.1/" xml:lang="en_US">
     <dc:title>Bridge MCP</dc:title>
     <dc:description>Lets the Bridge MCP server on this computer browse and organize files in Bridge.</dc:description>
</ScriptInfo>
@@@END_XML@@@
*/
(function () {
var PROTOCOL = 1;
var POLL_MS = 100;
var HEARTBEAT_MS = 2000;
/** The installer puts the full path here, because environment variables can lose letters such as "ü". */
var ROOT = "@BRIDGE_FOLDER@";
var lastBeat = 0;
var running = false;

function fail(code, message) {
  var error = new Error(message);
  error.mcpCode = code;
  throw error;
}

// ---------------------------------------------------------------- JSON

function quote(text) {
  var out = '"';
  for (var i = 0; i < text.length; i++) {
    var c = text.charAt(i);
    var code = text.charCodeAt(i);
    if (c === '"' || c === "\\") out += "\\" + c;
    else if (code < 32 || code > 126) out += "\\u" + ("000" + code.toString(16)).slice(-4);
    else out += c;
  }
  return out + '"';
}

function stringify(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") return isFinite(value) ? String(value) : "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return quote(value);
  var parts = [];
  if (value instanceof Array) {
    for (var i = 0; i < value.length; i++) parts.push(stringify(value[i]));
    return "[" + parts.join(",") + "]";
  }
  for (var key in value) {
    if (value.hasOwnProperty(key) && value[key] !== undefined) parts.push(quote(key) + ":" + stringify(value[key]));
  }
  return "{" + parts.join(",") + "}";
}

/** Only text that is pure JSON reaches eval. This is the check from Douglas Crockford's json2.js.
 * ExtendScript ends a regular expression at a / inside brackets unless it is escaped. */
function parseJson(text) {
  var rest = text
    .replace(/\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g, "@")
    .replace(/"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?/g, "]")
    .replace(/(?:^|:|,)(?:\s*\[)+/g, "");
  if (!/^[\],:{}\s]*$/.test(rest)) fail("VALIDATION_ERROR", "The request is not valid JSON");
  return eval("(" + text + ")");
}

// ---------------------------------------------------------------- helpers

function pad(n) {
  return n < 10 ? "0" + n : String(n);
}

function iso(date) {
  if (!date || isNaN(date.getTime())) return null;
  return date.getUTCFullYear() + "-" + pad(date.getUTCMonth() + 1) + "-" + pad(date.getUTCDate()) + "T" + pad(date.getUTCHours()) + ":" + pad(date.getUTCMinutes()) + ":" + pad(date.getUTCSeconds()) + "Z";
}

/** ExtendScript reads %20 in a path as a space, so a file with % in its name would be taken for another one. */
function plain(path) {
  return path.replace(/%/g, "%25");
}

function toFile(path) {
  return new File(plain(path));
}

function toFolder(path) {
  return new Folder(plain(path));
}

/** The thumbnail of an existing file or folder. */
function thumb(path) {
  // On Windows, File() of a folder path returns a Folder.
  var spec = toFile(path);
  if (!spec.exists) spec = toFolder(path);
  if (!spec.exists) fail("FILE_NOT_FOUND", "Not found: " + path);
  if (spec instanceof File && toFolder(path).exists) spec = toFolder(path);
  return new Thumbnail(spec);
}

function fileThumb(path) {
  var t = thumb(path);
  if (t.spec instanceof Folder) fail("VALIDATION_ERROR", "This is a folder, not a file: " + path);
  return t;
}

function folderSpec(path) {
  var folder = toFolder(path);
  if (!folder.exists) fail("FILE_NOT_FOUND", "Folder not found: " + path);
  return folder;
}

/** Runs `work` for each path. One failing file does not stop the others. */
function each(paths, work) {
  var out = { done: [], failed: [] };
  for (var i = 0; i < paths.length; i++) {
    try {
      out.done.push(work(paths[i]));
    } catch (e) {
      out.failed.push({ path: paths[i], code: e.mcpCode || "APP_ERROR", message: String(e.message || e) });
    }
  }
  return out;
}

function describe(path) {
  var t = thumb(path);
  var spec = t.spec;
  if (spec instanceof Folder) return { path: spec.fsName, name: t.name, type: "folder", modified: iso(spec.modified) };
  var quick = t.core.quickMetadata;
  var out = {
    path: spec.fsName, name: t.name, type: "file", mimeType: t.mimeType || null, size: spec.length, modified: iso(spec.modified),
    rating: t.rating || 0, label: t.label || null, rotation: t.rotation || 0
  };
  if (quick.width) {
    out.width = quick.width;
    out.height = quick.height;
  }
  // Bridge answers 1900 when the file does not say when it was taken.
  var taken = t.bestCreationDate;
  if (taken && taken.getFullYear() > 1901) out.taken = iso(taken);
  return out;
}

// ---------------------------------------------------------------- metadata

var LR = "http://ns.adobe.com/lightroom/1.0/";
var AUX = "http://ns.adobe.com/exif/1.0/aux/";

/** Texts that can be written: [namespace, property, kind]. */
function fields() {
  return {
    title: [XMPConst.NS_DC, "title", "lang"],
    description: [XMPConst.NS_DC, "description", "lang"],
    copyright: [XMPConst.NS_DC, "rights", "lang"],
    creator: [XMPConst.NS_DC, "creator", "list"],
    jobTitle: [XMPConst.NS_PHOTOSHOP, "AuthorsPosition", "text"],
    headline: [XMPConst.NS_PHOTOSHOP, "Headline", "text"],
    credit: [XMPConst.NS_PHOTOSHOP, "Credit", "text"],
    source: [XMPConst.NS_PHOTOSHOP, "Source", "text"],
    instructions: [XMPConst.NS_PHOTOSHOP, "Instructions", "text"],
    city: [XMPConst.NS_PHOTOSHOP, "City", "text"],
    state: [XMPConst.NS_PHOTOSHOP, "State", "text"],
    country: [XMPConst.NS_PHOTOSHOP, "Country", "text"]
  };
}

function loadXmp() {
  if (!ExternalObject.AdobeXMPScript) ExternalObject.AdobeXMPScript = new ExternalObject("lib:AdobeXMPScript");
  XMPMeta.registerNamespace(LR, "lr");
}

function readXmp(t) {
  loadXmp();
  var metadata = t.synchronousMetadata;
  var packet = metadata ? metadata.serialize() : "";
  return packet ? new XMPMeta(packet) : new XMPMeta();
}

function list(xmp, ns, name) {
  var out = [];
  for (var i = 1; i <= xmp.countArrayItems(ns, name); i++) out.push(String(xmp.getArrayItem(ns, name, i)));
  return out;
}

function readField(xmp, field) {
  if (field[2] === "lang") {
    var text = xmp.doesPropertyExist(field[0], field[1]) ? xmp.getLocalizedText(field[0], field[1], null, "x-default") : null;
    return text ? String(text) : null;
  }
  if (field[2] === "list") return list(xmp, field[0], field[1]).join("; ") || null;
  var value = xmp.getProperty(field[0], field[1]);
  return value ? String(value) : null;
}

function writeField(xmp, field, value) {
  xmp.deleteProperty(field[0], field[1]);
  if (!value) return;
  if (field[2] === "lang") xmp.setLocalizedText(field[0], field[1], null, "x-default", value);
  else if (field[2] === "list") xmp.appendArrayItem(field[0], field[1], value, 0, XMPConst.ARRAY_IS_ORDERED);
  else xmp.setProperty(field[0], field[1], value);
}

function has(items, value) {
  for (var i = 0; i < items.length; i++) if (items[i] === value) return true;
  return false;
}

function writeBag(xmp, ns, name, items) {
  xmp.deleteProperty(ns, name);
  for (var i = 0; i < items.length; i++) xmp.appendArrayItem(ns, name, items[i], 0, XMPConst.ARRAY_IS_UNORDERED);
}

function editKeywords(xmp, add, remove) {
  var old = list(xmp, XMPConst.NS_DC, "subject");
  var next = [];
  var i;
  for (i = 0; i < old.length; i++) if (!has(remove, old[i])) next.push(old[i]);
  for (i = 0; i < add.length; i++) if (!has(next, add[i])) next.push(add[i]);
  writeBag(xmp, XMPConst.NS_DC, "subject", next);
  // Lightroom and Bridge can keep a second list with parents, such as "Places|Italy".
  var paths = list(xmp, LR, "hierarchicalSubject");
  var kept = [];
  for (i = 0; i < paths.length; i++) if (!has(remove, paths[i].split("|").pop())) kept.push(paths[i]);
  if (kept.length !== paths.length) writeBag(xmp, LR, "hierarchicalSubject", kept);
}

function readMetadata(path) {
  var t = fileThumb(path);
  var xmp = readXmp(t);
  var out = describe(path);
  var all = fields();
  for (var name in all) if (all.hasOwnProperty(name)) out[name] = readField(xmp, all[name]);
  out.keywords = list(xmp, XMPConst.NS_DC, "subject");
  var item = function (ns, property) {
    var value = xmp.getProperty(ns, property);
    return value ? String(value) : undefined;
  };
  out.camera = {
    make: item(XMPConst.NS_TIFF, "Make"), model: item(XMPConst.NS_TIFF, "Model"), lens: item(AUX, "Lens"),
    exposureTime: item(XMPConst.NS_EXIF, "ExposureTime"), fNumber: item(XMPConst.NS_EXIF, "FNumber"),
    iso: list(xmp, XMPConst.NS_EXIF, "ISOSpeedRatings")[0], focalLength: item(XMPConst.NS_EXIF, "FocalLength"),
    taken: item(XMPConst.NS_EXIF, "DateTimeOriginal"),
    latitude: item(XMPConst.NS_EXIF, "GPSLatitude"), longitude: item(XMPConst.NS_EXIF, "GPSLongitude")
  };
  var quick = t.core.quickMetadata;
  out.colorProfile = quick.colorProfile || null;
  out.bitDepth = quick.bitDepth || null;
  return out;
}

function updateMetadata(path, args) {
  var t = fileThumb(path);
  if (!t.core.itemContent.canSetXmp) fail("NOT_SUPPORTED", "Bridge cannot write metadata to this file: " + path);
  if (t.locked) fail("APP_ERROR", "The file is read-only: " + path);
  var xmp = readXmp(t);
  if (args.rating !== undefined) xmp.setProperty(XMPConst.NS_XMP, "Rating", String(args.rating));
  if (args.label !== undefined) {
    if (args.label) xmp.setProperty(XMPConst.NS_XMP, "Label", args.label);
    else xmp.deleteProperty(XMPConst.NS_XMP, "Label");
  }
  var all = fields();
  var values = args.fields || {};
  for (var name in values) if (values.hasOwnProperty(name) && all.hasOwnProperty(name)) writeField(xmp, all[name], values[name]);
  if (args.addKeywords || args.removeKeywords) editKeywords(xmp, args.addKeywords || [], args.removeKeywords || []);
  t.synchronousMetadata = new Metadata(xmp.serialize(XMPConst.SERIALIZE_OMIT_PACKET_WRAPPER | XMPConst.SERIALIZE_USE_COMPACT_FORMAT));

  // Read it back: Bridge does not report a write that failed.
  var now = readXmp(fileThumb(path));
  for (name in values) {
    if (values.hasOwnProperty(name) && readField(now, all[name]) !== (values[name] || null)) fail("APP_ERROR", "Bridge did not save the metadata of " + path);
  }
  if ((args.rating !== undefined) && Number(now.getProperty(XMPConst.NS_XMP, "Rating") || 0) !== args.rating) fail("APP_ERROR", "Bridge did not save the rating of " + path);
  var keywords = list(now, XMPConst.NS_DC, "subject");
  for (var i = 0; i < (args.addKeywords || []).length; i++) {
    if (!has(keywords, args.addKeywords[i])) fail("APP_ERROR", "Bridge did not save the keywords of " + path);
  }
  var label = now.getProperty(XMPConst.NS_XMP, "Label");
  return { path: t.spec.fsName, rating: Number(now.getProperty(XMPConst.NS_XMP, "Rating") || 0), label: label ? String(label) : null, keywords: keywords };
}

function rotate(path, degrees) {
  var t = fileThumb(path);
  if (!t.core.itemContent.canRotate) fail("NOT_SUPPORTED", "Bridge cannot rotate this file: " + path);
  var next = (((t.rotation || 0) + degrees) % 360 + 360) % 360;
  if (next === 270) next = -90;
  // Setting this property turns the picture by that much more. It does not set the total.
  t.rotation = degrees;
  if (fileThumb(path).rotation !== next) fail("APP_ERROR", "Bridge did not rotate " + path);
  return { path: t.spec.fsName, rotation: next };
}

// ---------------------------------------------------------------- pictures

/** Writes a JPEG. exportTo writes JPEG data whatever the file name says, so no other format is offered. */
function render(args) {
  var t = fileThumb(args.path);
  var content = t.core.itemContent;
  var bitmap = null;
  if (args.size > 256 && content.canGetFullSize) bitmap = t.core.fullsize.fullsize;
  if (!bitmap && args.size > 256 && content.canGetPreview) bitmap = t.core.preview.preview;
  if (!bitmap && content.canGetThumbnail) bitmap = t.core.thumbnail.thumbnail;
  if (!bitmap || !bitmap.width) fail("NOT_SUPPORTED", "Bridge has no picture of this file: " + args.path);
  if (Math.max(bitmap.width, bitmap.height) > args.size) bitmap = bitmap.resize(args.size);
  if (t.rotation) bitmap = bitmap.rotate(t.rotation);
  var target = toFile(args.target);
  bitmap.exportTo(target, args.quality);
  target = toFile(args.target);
  if (!target.exists || !target.length) fail("APP_ERROR", "Bridge did not write " + args.target);
  return { path: target.fsName, width: bitmap.width, height: bitmap.height, size: target.length };
}

// ---------------------------------------------------------------- files

/** Copies or moves with Bridge, which takes the .xmp file of a raw photo along. */
function transfer(path, folder, move) {
  var t = fileThumb(path);
  var target = toFile(folder.fsName + "/" + t.name);
  if (target.exists) fail("FILE_EXISTS", "There is already a file " + target.fsName);
  if (move) t.moveTo(folder);
  else t.copyTo(folder);
  if (!toFile(target.fsName).exists || (move && toFile(path).exists)) fail("APP_ERROR", "Bridge did not " + (move ? "move " : "copy ") + path);
  return { from: toFile(path).fsName, path: target.fsName };
}

function rename(path, name) {
  var t = fileThumb(path);
  var target = toFile(t.spec.parent.fsName + "/" + name);
  if (target.exists && t.name.toLowerCase() !== name.toLowerCase()) fail("FILE_EXISTS", "There is already a file " + target.fsName);
  // Bridge ignores a new name until it has loaded what it knows about the file.
  if (!t.core.item.canSetName) fail("APP_ERROR", "Bridge cannot rename " + path);
  t.name = name;
  if (!toFile(target.fsName).exists) fail("APP_ERROR", "Bridge did not rename " + path);
  return { from: toFile(path).fsName, path: target.fsName };
}

function trash(path) {
  var t = fileThumb(path);
  t.remove();
  if (toFile(path).exists) fail("APP_ERROR", "Bridge did not delete " + path);
  return { path: path };
}

// ---------------------------------------------------------------- collections

function findCollection(name) {
  var all = app.getCollections();
  for (var i = 0; i < all.length; i++) if (all[i].name === name) return all[i];
  return null;
}

function collection(name) {
  var found = findCollection(name);
  if (!found) fail("NOT_FOUND", 'There is no collection "' + name + '". Use list_collections.');
  return found;
}

function members(target) {
  var items = app.getCollectionMembers(target) || [];
  var out = [];
  for (var i = 0; i < items.length; i++) if (items[i].path) out.push(items[i].path);
  return out;
}

// ---------------------------------------------------------------- operations

function shownDocument() {
  if (!app.documents.length) fail("APP_ERROR", "No Bridge window is open.");
  return app.document;
}

function shownFolder() {
  return app.documents.length ? String(app.document.thumbnail.path || app.document.thumbnail.name) : null;
}

var operations = {
  status: function () {
    return { version: app.version, locale: app.locale, folder: shownFolder(), selected: app.documents.length ? app.document.selectionLength : 0 };
  },
  describe: function (args) {
    return each(args.paths, describe);
  },
  read_metadata: function (args) {
    return each(args.paths, readMetadata);
  },
  update_metadata: function (args) {
    return each(args.paths, function (path) { return updateMetadata(path, args); });
  },
  rotate: function (args) {
    return each(args.paths, function (path) { return rotate(path, args.degrees); });
  },
  render: render,
  browse: function (args) {
    // app.browseTo would open another tab each time.
    if (app.documents.length) app.document.thumbnail = new Thumbnail(folderSpec(args.path));
    else app.browseTo(folderSpec(args.path));
    return { folder: shownFolder() };
  },
  /** Bridge fills its window in the background, so the server repeats this until every file is there. */
  select: function (args) {
    var doc = shownDocument();
    doc.deselectAll();
    for (var i = 0; i < args.paths.length; i++) doc.select(thumb(args.paths[i]));
    return { folder: shownFolder(), selected: doc.selectionLength };
  },
  selection: function () {
    var doc = shownDocument();
    var items = doc.selections;
    var paths = [];
    for (var i = 0; i < items.length; i++) if (items[i].path) paths.push(items[i].path);
    return { folder: shownFolder(), paths: paths };
  },
  refresh: function (args) {
    var folder = folderSpec(args.path);
    app.purgeFolderCache(new Thumbnail(folder));
    if (app.documents.length) app.document.refresh();
    return { folder: folder.fsName };
  },
  create_folder: function (args) {
    var folder = toFolder(args.path);
    if (!folder.exists && !folder.create()) fail("APP_ERROR", "Bridge could not create " + args.path);
    return { path: folder.fsName };
  },
  copy: function (args) {
    var folder = folderSpec(args.folder);
    return each(args.paths, function (path) { return transfer(path, folder, false); });
  },
  move: function (args) {
    var folder = folderSpec(args.folder);
    return each(args.paths, function (path) { return transfer(path, folder, true); });
  },
  rename: function (args) {
    return rename(args.path, args.name);
  },
  trash: function (args) {
    return each(args.paths, trash);
  },
  collections: function () {
    var out = [];
    var all = app.getCollections();
    var i;
    for (i = 0; i < all.length; i++) out.push({ name: all[i].name, type: "collection", files: members(all[i]).length });
    all = app.getSmartCollections();
    for (i = 0; i < all.length; i++) out.push({ name: all[i].name, type: "smart collection" });
    return out;
  },
  collection_members: function (args) {
    return members(collection(args.name));
  },
  create_collection: function (args) {
    if (findCollection(args.name)) fail("FILE_EXISTS", 'There is already a collection "' + args.name + '".');
    app.createCollection(args.name);
    collection(args.name);
    return { name: args.name };
  },
  rename_collection: function (args) {
    var old = collection(args.name);
    if (findCollection(args.newName)) fail("FILE_EXISTS", 'There is already a collection "' + args.newName + '".');
    // app.renameCollection loses files and keeps the old collection (Bridge 17.0.2), so copy it, check it and delete the old one.
    var items = app.getCollectionMembers(old) || [];
    var next = app.createCollection(args.newName);
    for (var i = 0; i < items.length; i++) app.addCollectionMember(next, items[i]);
    if (members(collection(args.newName)).length !== items.length) {
      app.deleteCollection(next);
      fail("APP_ERROR", "Bridge could not copy every file to the new collection. Nothing was changed.");
    }
    app.deleteCollection(old);
    return { name: args.newName };
  },
  delete_collection: function (args) {
    if (app.deleteCollection(collection(args.name)) === false) fail("APP_ERROR", "Bridge did not delete the collection.");
    return { name: args.name };
  },
  change_collection: function (args) {
    var target = collection(args.name);
    return each(args.paths, function (path) {
      // Removing also works for a file that is gone from the disk.
      var t = args.remove ? new Thumbnail(toFile(path)) : fileThumb(path);
      if (args.remove) app.removeCollectionMember(target, t);
      else if (!app.isCollectionMember(target, t)) app.addCollectionMember(target, t);
      if (app.isCollectionMember(target, t) === args.remove) fail("APP_ERROR", "Bridge did not change the collection for " + path);
      return { path: path };
    });
  }
};

// ---------------------------------------------------------------- the loop

function makeFolder(path) {
  var folder = toFolder(path);
  if (!folder.exists) folder.create();
  return folder;
}

/** Written under another name first, so the server never reads half a file. */
function write(path, value) {
  var file = toFile(path + ".tmp");
  file.encoding = "UTF-8";
  if (!file.open("w")) return;
  file.write(stringify(value));
  file.close();
  var target = toFile(path);
  if (target.exists) target.remove();
  file.rename(target.name);
}

function runRequest(id, request) {
  var response = ROOT + "/responses/" + id + ".json";
  var answer;
  if (!operations.hasOwnProperty(request.op)) {
    answer = { ok: false, error: { code: "VALIDATION_ERROR", message: "Unknown operation: " + request.op } };
  } else {
    // Without this, Bridge answers before it has read a file, with a rating of 0 for example.
    var synchronous = app.synchronousMode;
    app.synchronousMode = true;
    try {
      answer = { ok: true, result: operations[request.op](request.args) };
    } catch (e) {
      answer = { ok: false, error: { code: e.mcpCode || "APP_ERROR", message: String(e.message || e) } };
    } finally {
      app.synchronousMode = synchronous;
    }
  }
  write(response, answer);
}

function tick() {
  // A dialog can let the next task start before this one is done.
  if (running) return;
  running = true;
  try {
    var now = new Date().getTime();
    if (now - lastBeat >= HEARTBEAT_MS) {
      lastBeat = now;
      makeFolder(ROOT + "/requests");
      makeFolder(ROOT + "/responses");
      write(ROOT + "/status.json", { protocol: PROTOCOL, time: now, version: app.version });
    }
    var files = toFolder(ROOT + "/requests").getFiles("*.json") || [];
    files.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      file.encoding = "UTF-8";
      if (!file.open("r")) continue;
      var text = file.read();
      file.close();
      // Deleting claims the request. If the server withdrew it first, it must not run.
      if (!file.remove()) continue;
      var id = file.name.replace(/\.json$/, "");
      if (!/^[0-9a-f\-]+$/.test(id)) continue;
      var request = null;
      try {
        request = parseJson(text);
      } catch (e) {
        write(ROOT + "/responses/" + id + ".json", { ok: false, error: { code: "VALIDATION_ERROR", message: "The request is not valid JSON" } });
        continue;
      }
      if (request.expiresAt > new Date().getTime()) runRequest(id, request);
    }
    // The time spent on requests must not look like a stopped script.
    if (files.length) lastBeat = 0;
  } finally {
    running = false;
  }
}

// Running the script again replaces the loop that is already there.
if ($.global.bridgeMcp) app.cancelTask($.global.bridgeMcp.task);
$.global.bridgeMcp = {
  /** Each run plans the next one. A repeating task this short keeps the tasks of other scripts from ever running. */
  plan: function () {
    $.global.bridgeMcp.task = app.scheduleTask("$.global.bridgeMcp.run()", POLL_MS, false);
  },
  run: function () {
    try {
      tick();
    } catch (e) {
      // An error here would end the loop. The next run tries again.
    }
    $.global.bridgeMcp.plan();
  }
};
$.global.bridgeMcp.plan();
})();
