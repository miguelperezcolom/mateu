// A definition file that cannot be read, or is named and missing, may have been closing something: what depends
// on it is refused until it is fixed, and the rest of the application works. The log says the file and the line;
// the user, only that the page is not available (in development mode, the file and the line too).
import { readFileSync } from "node:fs";
import { basename, relative } from "node:path";
import { parse } from "yaml";
import { UserFacingException } from "../uidl/messages.js";
import { devMode, type Logger } from "./errors.js";

/** What a file says, or why it cannot be read (its text, when only its YAML is wrong). */
export interface SpecFile {
  data?: unknown;
  problem?: string;
  text?: string;
}

export function readSpec(file: string, root: string | null, options: { merge?: boolean } = {}): SpecFile {
  const name = root ? relative(root, file).replace(/\\/g, "/") : file;
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    return { problem: `${name}: ${(e as NodeJS.ErrnoException).code ?? (e as Error).message}` };
  }
  try {
    return { data: parse(text, options), text };
  } catch (e) {
    const { message, linePos } = e as { message: string; linePos?: { line: number }[] };
    return { text, problem: `${name}${linePos?.[0] ? `, line ${linePos[0].line}` : ""}: ${message.split("\n")[0]!.replace(/ at line \d+, column \d+:?$/, "")}` };
  }
}

const NAMED: Record<string, string> = { routes: "Routes", actions: "Actions", components: "Components", sources: "Sources", offline: "Offline", types: "Types" };

// However it is written; to take a page for a file of routes only refuses more.
const ROUTES = /\broutes["']?\s*:|\btype["']?\s*:\s*(!\S*\s+)?["']?(Routes|UI)\b/;
// What says it is something else: a page, or another kind of file.
const PAGE = /\b(?:layout["']?\s*:|type["']?\s*:\s*(?:!\S*\s+)?["']?[A-Z])/;
const TYPE = /\btype["']?\s*:\s*(?:!\S*\s+)?["']?(Actions|Sources|Components)\b/;

/** What kind of file it is, by its name or by what can still be read of it: "" for a page, undefined when
 *  nothing says: it may be one of routes. */
export function kindOfUnreadable(file: string, text: string | undefined): string | undefined {
  return NAMED[basename(file).replace(/\.ya?ml$/, "")] ?? (text === undefined ? undefined : ROUTES.test(text) ? "Routes" : (TYPE.exec(text)?.[1] ?? (PAGE.test(text) ? "" : undefined)));
}

/** Refuses the request, for what `problem` says. */
export function refuseUnreadable(problem: string, logger: Pick<Logger, "error">, dev = devMode()): never {
  logger.error(`Refused request: a definition cannot be read: ${problem}. What depends on it is not served until it is fixed`);
  throw new UserFacingException(dev ? `This page is not available. Development mode: ${problem}` : "This page is not available.", "Not available");
}
