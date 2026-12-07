// Editable views (Java's EditableView / AutoEditableView): a read view with an Edit button that
// flips to the editor; Save stores it and flips back. Routes: <route> / <route>/view, <route>/edit.
import { classMarker } from "./meta.js";
import type { Awaitable } from "./crud.js";

export abstract class EditableView<V extends object = object, E extends object = V> {
  static readonly mateuPageType = "detail";
  abstract view(): Awaitable<V>;
  abstract editor(): Awaitable<E>;
  abstract save(editor: E): Awaitable<void>;
  /** Whether it can be edited at all (default: the class carries @readOnly). */
  readOnly(): boolean {
    return classMarker<boolean>(this.constructor, "readOnly") === true;
  }
}

/** An editable view over one record: `load()` it, `persist()` it. */
export abstract class AutoEditableView<T extends object> extends EditableView<T, T> {
  abstract load(): Awaitable<T>;
  abstract persist(entity: T): Awaitable<void>;
  view(): Awaitable<T> {
    return this.load();
  }
  editor(): Awaitable<T> {
    return this.load();
  }
  save(editor: T): Awaitable<void> {
    return this.persist(editor);
  }
}

export function isEditableView(cls: Function | undefined): boolean {
  return !!cls && cls.prototype instanceof EditableView;
}
