import { readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { actual, expected, YamlCase } from "./conformance/runner.js";

/**
 * YAML cases whose expected.json was generated from the Java reference (WireConformanceTest, like
 * the corpus) but which are not in conformance/cases YET because another port does not render them
 * (the .NET and Python halves of the conformance matrix's parity work). Each runs here exactly like
 * a corpus case; promote it to conformance/cases (and wire it in every runner) with those ports.
 */
const PENDING = resolve(dirname(fileURLToPath(import.meta.url)), "conformance/pending");
const cases = readdirSync(PENDING).filter((d) => statSync(join(PENDING, d)).isDirectory()).sort();

describe("pending YAML conformance cases (Java goldens, not yet in the shared corpus)", () => {
  for (const kase of cases) {
    test(kase, async () => {
      const mine = await actual({ classes: [], cases: { [kase]: YamlCase } }, kase, PENDING);
      expect(mine).toEqual(expected(kase, PENDING));
    });
  }
});
