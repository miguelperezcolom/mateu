// Development mode (live reload), the twin of Java's io.mateu.core.infra.dev and Python's dev_specs. OFF unless asked for
// (`liveReload: true`, or MATEU_DEV=true). The specs directory is polled; on a change what was read from it is read
// again and the open browsers are told, with the same JSON events as the other backends.
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import type { Logger } from "./errors.js";

export const EVENTS_PATH = "/mateu/dev/events";
export const RELOAD_PATH = "/mateu/dev/reload";
export const PING_MILLIS = 15_000;
const POLL_MILLIS = 300;

export function devModeFromEnv(): boolean {
  return ["true", "1"].includes((process.env["MATEU_DEV"] ?? "").toLowerCase());
}

const APP_LEVEL = /^type:\s*['"]?(UI|Routes|AppShell|App|Project|Environment|Translations|Actions|Types)['"]?\s*$/m;

/** Whether a change of this file re-renders the whole app, not only the page. */
function appLevel(file: string): boolean {
  if (["routes.yaml", "routes.yml", "sources.yaml", "project.yaml", "actions.yaml", "types.yaml"].includes(basename(file))) return true;
  if (["translations", "environments"].includes(basename(dirname(file)))) return true;
  try {
    return APP_LEVEL.test(readFileSync(file, "utf8"));
  } catch {
    return true; // deleted: whatever it was, it may have been a mount
  }
}

function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (at: string) => {
    let entries;
    try {
      entries = readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const path = join(at, e.name);
      if (e.isDirectory()) walk(path);
      else {
        try {
          const s = statSync(path);
          out.set(path, `${s.size}:${s.mtimeMs}`);
        } catch {
          /* gone while listing */
        }
      }
    }
  };
  walk(dir);
  return out;
}

export class DevMode {
  /** Identifies this start: a client seeing it change knows the server restarted. */
  readonly bootId = randomUUID();
  private readonly listeners = new Set<(event: string) => void>();
  private timer?: NodeJS.Timeout;
  private seen = new Map<string, string>();

  constructor(
    readonly specsDirectory: string | null,
    private readonly reread: () => void,
    private readonly logger: Logger,
  ) {
    logger.warn(`MATEU DEVELOPMENT MODE IS ON: ${specsDirectory ? `specs in ${resolve(specsDirectory)} are watched and ` : ""}${EVENTS_PATH} / ${RELOAD_PATH} are served. NEVER enable this in production.`);
    if (!specsDirectory) return;
    this.seen = snapshot(specsDirectory);
    this.timer = setInterval(() => this.poll(), POLL_MILLIS);
    this.timer.unref?.();
  }

  private poll(): void {
    const now = snapshot(this.specsDirectory!);
    const files = [...new Set([...now.keys(), ...this.seen.keys()])].filter((f) => now.get(f) !== this.seen.get(f)).sort((a, b) => a.localeCompare(b));
    if (!files.length) return;
    this.seen = now;
    this.changed(files);
  }

  private apply(): void {
    try {
      this.reread();
    } catch (e) {
      this.logger.warn(`live reload: the specs could not be read: ${(e as Error).message}`);
    }
  }

  private changed(files: string[]): void {
    this.apply();
    const scope = files.some(appLevel) ? "app" : "page";
    this.emit({ type: "specs-changed", files: files.map((f) => "specs/ui/" + relative(this.specsDirectory!, f).split("\\").join("/")), scope });
  }

  /** `POST /mateu/dev/reload`: re-render the screen of every open browser. */
  reload(scope: string | null): void {
    this.apply();
    this.emit({ type: "reload", scope: scope === "app" ? "app" : "page" });
  }

  hello(): string {
    return JSON.stringify({ type: "hello", bootId: this.bootId });
  }

  subscribe(listener: (event: string) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private emit(event: Record<string, unknown>): void {
    const payload = JSON.stringify(event);
    for (const l of [...this.listeners]) l(payload);
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.listeners.clear();
  }
}
