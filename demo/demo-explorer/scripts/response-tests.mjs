// The same assertion in five languages, evaluated on an actual Explorer response.
// Wire tests are separate from examples that implement a feature on another backend.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export function checks() {
  const root = fileURLToPath(new URL('../src/main/resources/explorer/entries/', import.meta.url))
  const result = []
  for (const area of readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory())) {
    const dir = join(root, area.name)
    for (const file of readdirSync(dir).filter(f => f.endsWith('.yaml'))) {
      const entry = readFileSync(join(dir, file), 'utf8')
      const line = entry.match(/^wireCheck: (.+)$/m)
      if (!line) continue
      const id = file.slice(0, -5)
      const group = entry.match(/^group: ([\w-]+)$/m)[1]
      const [key, value] = JSON.parse(line[1])
      result.push({ id, route: '/' + [area.name, group, id].join('/'), key, value })
    }
  }
  return result
}

export function sources({ id, key, value }) {
  const file = JSON.stringify('target/wire/' + id + '.json')
  const prop = JSON.stringify(key)
  const expected = JSON.stringify(value)
  const comment = 'Capture the live response with node e2e/capture.mjs, then check ' + id + '.'
  return {
    java: `// ${comment}
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.File;

class ResponseTest {
  public static void main(String[] args) throws Exception {
    var mapper = new ObjectMapper();
    var root = mapper.readTree(new File(${file}));
    var expected = mapper.valueToTree(${expected});
    if (!root.path("fragments").findValues(${prop}).contains(expected)) {
      throw new AssertionError("Unexpected ${key}");
    }
  }
}
`,
    cs: `// ${comment}
using System;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;

static bool Matches(JsonNode? node) => node switch
{
    JsonObject obj => JsonNode.DeepEquals(obj[${prop}], JsonValue.Create(${expected}))
        || obj.Any(pair => Matches(pair.Value)),
    JsonArray array => array.Any(Matches),
    _ => false
};

var reply = JsonNode.Parse(File.ReadAllText(${file}));
if (!Matches(reply?["fragments"])) throw new Exception("Unexpected ${key}");
`,
    ts: `// ${comment}
import { readFileSync } from "node:fs";

function matches(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  return (node as Record<string, unknown>)[${prop}] === ${expected}
    || Object.values(node).some(matches);
}

const reply = JSON.parse(readFileSync(${file}, "utf8"));
if (!matches(reply.fragments)) throw new Error("Unexpected ${key}");
`,
    py: `# ${comment}
from pathlib import Path
import json


def matches(node):
    if isinstance(node, dict):
        return node.get(${prop}) == ${value === true ? 'True' : expected} or any(map(matches, node.values()))
    return isinstance(node, list) and any(map(matches, node))


reply = json.loads(Path(${file}).read_text(encoding="utf-8"))
assert matches(reply["fragments"]), "Unexpected ${key}"
`,
    rs: `// ${comment}
use serde_json::{json, Value};

fn matches(node: &Value) -> bool {
    match node {
        Value::Object(obj) => node[${prop}] == json!(${expected}) || obj.values().any(matches),
        Value::Array(items) => items.iter().any(matches),
        _ => false,
    }
}

fn main() {
    let source = std::fs::read_to_string(${file}).unwrap();
    let reply: Value = serde_json::from_str(&source).unwrap();
    assert!(matches(&reply["fragments"]), "Unexpected ${key}");
}
`,
  }
}
