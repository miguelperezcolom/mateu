// What a field holds is read, to be sent or written as text, only where the code asks who is reading. A function that
// reads `x[f.name]` and does not ask says here why it may.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const CORE = join(__dirname, "../src/core");
const ASKS = /\b(permitted|mayRead\w*|mayWrite\w*|theirs|mine|readable\w*|unreadable\w*|visible|editable|isEditable|keeps)\b/;
const ALLOWED: Record<string, string[]> = {
  "is no record of the application, or only its type is looked at": ["restSources.ts:catalog", "pageInference.ts:fieldValues", "mapper/pageType.ts:pageTypeOf", "mapper/mapper.ts:fieldOptions", "lookups.ts:nestedLookupActions"],
  "compares or tells apart what the server has: nothing of it is sent": ["editableNow.ts:locks", "heldValues.ts:has", "heldValues.ts:ofOtherClass", "heldValues.ts:textOf", "heldValues.ts:tellByWhatIsFixed", "heldValues.ts:saidOf", "heldValues.ts:refusePart", "pageScope.ts:ofNoStoredRecord", "rowButtons.ts:offeringList"],
  "is what the caller sent, or what the server seals and takes out before it answers": ["islandLists.ts:scopeOf", "subresources.ts:context"],
  "is given the fields the caller may read": ["mapper/mapper.ts:nestedValue", "mapper/mapper.ts:mapHolderField", "mapper/mapper.ts:foldoutEmpty", "mapper/view.ts:nestedFormActionsAt"],
  "says what is wrong in what the caller has just sent": ["validation.ts:add", "validation.ts:violations", "validation.ts:rowViolations", "validation.ts:formViolations"],
};

function unasked(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(join(CORE, file), "utf8"), ts.ScriptTarget.Latest, true);
  const found = new Set<string>();
  const walk = (node: ts.Node, outer: ts.Node | undefined): void => {
    const named = (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || (ts.isVariableDeclaration(node) && !!node.initializer && ts.isArrowFunction(node.initializer))) && !outer ? node : outer;
    if (ts.isElementAccessExpression(node) && ts.isPropertyAccessExpression(node.argumentExpression) && node.argumentExpression.name.text === "name" && named) {
      const written = ts.isBinaryExpression(node.parent) && node.parent.left === node && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
      if (!written && !ASKS.test(named.getText())) found.add(`${file}:${(named as ts.FunctionDeclaration).name!.getText()}`);
    }
    ts.forEachChild(node, (child) => walk(child, named));
  };
  walk(source, undefined);
  return [...found];
}

test("a value is read where the code asks who reads", () => {
  const found = (readdirSync(CORE, { recursive: true }) as string[]).filter((file) => file.endsWith(".ts")).flatMap(unasked);
  const allowed = Object.values(ALLOWED).flat();
  expect(found.filter((one) => !allowed.includes(one)), "ask mapper.permitted(f)").toEqual([]);
  expect(allowed.filter((one) => !found.includes(one)), "no longer reads: take it out of the list").toEqual([]);
});
