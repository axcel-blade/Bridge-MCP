import { expect, it } from "vitest";
import { checkFileName, newName } from "../../src/utils/names.js";

it("fills in a pattern and keeps the extension", () => {
  expect(newName("/a/IMG_1.CR2", "Rome-{date}-{n:3}", 7, "2026-05-04T10:00:00Z")).toBe("Rome-2026-05-04-007.CR2");
  expect(newName("/a/x.y.jpg", "{name} {n}", 12, null)).toBe("x.y 12.jpg");
  expect(newName("/a/x.jpg", "{date}", 1, null)).toBe("undated.jpg");
  expect(newName("/a/{n}.jpg", "{name}", 1, null)).toBe("{n}.jpg");
});

it.each(["{other}", "a/b", "..\\x", "CON", "a:b", "{n:12}"])("refuses the pattern %j", (pattern) => {
  expect(() => newName("/a/x.jpg", pattern, 1, null)).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
});

it.each(["", "a.", "a ", "nul.jpg", "a\u0000.jpg", "x".repeat(241)])("refuses the file name %j", (name) => {
  expect(() => checkFileName(name)).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
});
