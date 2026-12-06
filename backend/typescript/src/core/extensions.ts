// The request kinds beyond a plain view — app shells, CRUDs, listings, wizards, archetypes,
// YAML pages — dispatched before (or instead of) the plain-view path.
import type { Json } from "../dtos/build.js";
import type { MapViewOptions } from "./mapper/view.js";
import type { RunActionRq } from "./request.js";
import type { Increment, SyncHandler } from "./sync.js";

export interface SyncExtension {
  before?(rq: RunActionRq): Promise<Increment | undefined> | Increment | undefined;
  forType?(type: Function, rq: RunActionRq): Promise<Increment | undefined> | Increment | undefined;
  action?(type: Function, instance: object, rq: RunActionRq, options: MapViewOptions): Promise<Increment | undefined> | Increment | undefined;
  result?(result: unknown, rq: RunActionRq | undefined): Promise<Increment | undefined> | Increment | undefined;
}

export class SyncExtensions {
  private readonly list: SyncExtension[] = [];

  constructor(readonly handler: SyncHandler) {}

  add(ext: SyncExtension): void {
    this.list.push(ext);
  }

  async before(rq: RunActionRq): Promise<Increment | undefined> {
    for (const e of this.list) {
      const r = await e.before?.(rq);
      if (r) return r;
    }
    return undefined;
  }

  async forType(type: Function, rq: RunActionRq): Promise<Increment | undefined> {
    for (const e of this.list) {
      const r = await e.forType?.(type, rq);
      if (r) return r;
    }
    return undefined;
  }

  async action(type: Function, instance: object, rq: RunActionRq, options: MapViewOptions): Promise<Increment | undefined> {
    for (const e of this.list) {
      const r = await e.action?.(type, instance, rq, options);
      if (r) return r;
    }
    return undefined;
  }

  async result(result: unknown, rq: RunActionRq | undefined): Promise<Increment | undefined> {
    for (const e of this.list) {
      const r = await e.result?.(result, rq);
      if (r) return r;
    }
    return undefined;
  }
}

export type { Json };
