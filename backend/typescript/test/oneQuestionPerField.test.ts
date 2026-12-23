// Who may see or change a field is asked in one place, fieldAccess.ts: `mayReadField` / `mayWriteField`, that count
// the class AND its definition files. A marker of a field read anywhere else counts the class alone.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const CORE = join(__dirname, "../src/core");
const FIELD_MARKER = /\.(?:marker(?:<[^>]*>)?|has)\(\s*"(?:eyesOnly|readOnlyUnless|disabledUnless)"/;
// says that a history cannot be told about it, whoever the caller is
const ALLOWED: Record<string, RegExp> = { "crud.ts": /const own = viewFields\(type\)\.filter\(\(f\) => f\.has\("eyesOnly"\)\)/ };

test("only fieldAccess.ts reads who a field is for", () => {
  const found = (readdirSync(CORE, { recursive: true }) as string[])
    .filter((file) => file.endsWith(".ts") && file !== "fieldAccess.ts")
    .flatMap((file) => readFileSync(join(CORE, file), "utf8").split("\n").flatMap((line, i) => (FIELD_MARKER.test(line) && !ALLOWED[file]?.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])));
  expect(found, "ask mayReadField / mayWriteField (or leftOpen, leftEnabled) instead").toEqual([]);
});
