import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { expect, test } from "vitest";
import { RendererFiles } from "../../src/http/ui-page.js";

/** A minimal zip writer for the test (deflated entries). */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = deflateRawSync(raw);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0x5000, 10);
    local.writeUInt16LE(0x5a21, 12);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0x5000, 12);
    central.writeUInt16LE(0x5a21, 14);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test("reads a renderer jar in place, only under static/", () => {
  const dir = mkdtempSync(join(tmpdir(), "mateu-jar-"));
  const jar = join(dir, "mateu-vaadin.jar");
  writeFileSync(jar, zip({ "static/_index.html": "<html>page</html>", "static/assets/a.js": "let a = 1;", "META-INF/MANIFEST.MF": "secret" }));
  const files = RendererFiles.at(jar);
  expect(files.indexTemplate()).toBe("<html>page</html>");
  expect(files.read("/assets/a.js")?.toString()).toBe("let a = 1;");
  expect(files.read("../META-INF/MANIFEST.MF")).toBeUndefined();
  expect(files.stamp("assets/a.js")?.[0]).toBe(10);
});
