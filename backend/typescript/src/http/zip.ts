// A tiny read-only zip (jar) reader — enough to serve a renderer jar in place: the central
// directory is parsed once, entries are inflated on demand with node:zlib. No dependency.
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  localHeaderOffset: number;
  modifiedMs: number;
}

function dosTime(date: number, time: number): number {
  const year = ((date >> 9) & 0x7f) + 1980;
  const month = ((date >> 5) & 0x0f) - 1;
  const day = date & 0x1f;
  const hours = (time >> 11) & 0x1f;
  const minutes = (time >> 5) & 0x3f;
  const seconds = (time & 0x1f) * 2;
  return new Date(year, month, day, hours, minutes, seconds).getTime();
}

export class ZipFile {
  readonly entries = new Map<string, ZipEntry>();

  constructor(readonly path: string) {
    const fd = openSync(path, "r");
    try {
      const size = statSync(path).size;
      const tailLength = Math.min(size, 65557);
      const tail = Buffer.alloc(tailLength);
      readSync(fd, tail, 0, tailLength, size - tailLength);
      let eocd = -1;
      for (let i = tailLength - 22; i >= 0; i--) {
        if (tail.readUInt32LE(i) === 0x06054b50) {
          eocd = i;
          break;
        }
      }
      if (eocd < 0) throw new Error(`${path} is not a zip file`);
      const count = tail.readUInt16LE(eocd + 10);
      const cdSize = tail.readUInt32LE(eocd + 12);
      const cdOffset = tail.readUInt32LE(eocd + 16);
      const cd = Buffer.alloc(cdSize);
      readSync(fd, cd, 0, cdSize, cdOffset);
      let p = 0;
      for (let n = 0; n < count && p + 46 <= cd.length; n++) {
        if (cd.readUInt32LE(p) !== 0x02014b50) break;
        const method = cd.readUInt16LE(p + 10);
        const time = cd.readUInt16LE(p + 12);
        const date = cd.readUInt16LE(p + 14);
        const compressedSize = cd.readUInt32LE(p + 20);
        const uncompressed = cd.readUInt32LE(p + 24);
        const nameLength = cd.readUInt16LE(p + 28);
        const extraLength = cd.readUInt16LE(p + 30);
        const commentLength = cd.readUInt16LE(p + 32);
        const localHeaderOffset = cd.readUInt32LE(p + 42);
        const name = cd.toString("utf8", p + 46, p + 46 + nameLength);
        this.entries.set(name, { name, method, compressedSize, size: uncompressed, localHeaderOffset, modifiedMs: dosTime(date, time) });
        p += 46 + nameLength + extraLength + commentLength;
      }
    } finally {
      closeSync(fd);
    }
  }

  read(name: string): Buffer | undefined {
    const e = this.entries.get(name);
    if (!e || name.endsWith("/")) return undefined;
    const fd = openSync(this.path, "r");
    try {
      const header = Buffer.alloc(30);
      readSync(fd, header, 0, 30, e.localHeaderOffset);
      if (header.readUInt32LE(0) !== 0x04034b50) return undefined;
      const start = e.localHeaderOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
      const data = Buffer.alloc(e.compressedSize);
      readSync(fd, data, 0, e.compressedSize, start);
      if (e.method === 0) return data;
      if (e.method === 8) return inflateRawSync(data);
      return undefined;
    } finally {
      closeSync(fd);
    }
  }
}
