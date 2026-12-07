// The coarse page type (`pageType` on the wire): Java's PageTypeResolver. An explicit
// @pageTemplate wins; an archetype base class says its family (a static `mateuPageType`);
// a view holding a MetricCard is a dashboard; anything else is a form.
import { classMarker } from "../../uidl/meta.js";
import { viewFields } from "../reflection.js";

export function pageTypeOf(cls: Function): string {
  const explicit = classMarker<string>(cls, "pageTemplate");
  if (explicit) return explicit;
  const family = (cls as unknown as { mateuPageType?: string }).mateuPageType;
  if (family) return family;
  for (const f of viewFields(cls)) {
    if (f.type.kind === "component" && (prototypeValue(cls, f.name) as { wireType?: string } | undefined)?.wireType === "MetricCard") return "dashboard";
  }
  return "form";
}

function prototypeValue(cls: Function, name: string): unknown {
  try {
    return (new (cls as new () => Record<string, unknown>)())[name];
  } catch {
    return undefined;
  }
}
