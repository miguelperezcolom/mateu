// What an action returns besides a new screen: messages (toasts), commands, banners.
import { stripUndefined, type Json } from "../dtos/build.js";

export type MessageVariant = "success" | "info" | "warning" | "error" | "contrast";

export interface MessageOptions {
  variant?: MessageVariant;
  title?: string;
  duration?: number;
  position?: string | null;
  undoLabel?: string;
  undoActionId?: string;
  undoParameters?: Record<string, unknown>;
  persistence?: "toast" | "sticky" | "inbox";
  key?: string;
  /** What the user can do from the message ("Open report", "Retry"…). */
  actions?: MessageAction[];
  /** The fields of the form that are wrong (field → message), in order; see {@link Message.invalid}. */
  fieldErrors?: Record<string, string>;
}

/**
 * An action of a Message, a finished LongTask or an inbox entry (EXPERIMENTAL; Java's
 * `MessageAction`): `route` navigates, else `actionId` (with `parameters`) runs; `style` is a hint
 * — primary | secondary | danger | undo.
 */
export class MessageAction {
  constructor(
    readonly label?: string,
    readonly actionId?: string,
    readonly parameters?: Record<string, unknown>,
    readonly route?: string,
    readonly style?: string,
  ) {}

  /** An action that runs `actionId` (with `parameters`). */
  static run(label: string, actionId: string, parameters?: Record<string, unknown>): MessageAction {
    return new MessageAction(label, actionId, parameters);
  }
  /** An action that navigates to `route`. */
  static open(label: string, route: string): MessageAction {
    return new MessageAction(label, undefined, undefined, route);
  }
  /** The same action with a style hint (primary, secondary, danger, undo). */
  withStyle(style: string): MessageAction {
    return new MessageAction(this.label, this.actionId, this.parameters, this.route, style);
  }
  toWire(): Json {
    return stripUndefined({ label: this.label, actionId: this.actionId, parameters: this.parameters, route: this.route, style: this.style });
  }
}

/** A message the user reads — a toast, a balloon, a snackbar: each renderer draws it its way. */
export class Message {
  readonly text: string;
  readonly options: MessageOptions;

  constructor(text: string, options: MessageOptions = {}) {
    this.text = text;
    this.options = options;
  }

  static success(text: string): Message {
    return new Message(text, { variant: "success", duration: 3000, position: null });
  }
  static info(text: string): Message {
    return new Message(text, { variant: "info", duration: 3000, position: null });
  }
  static warning(text: string): Message {
    return new Message(text, { variant: "warning", duration: 3000, position: null });
  }
  static error(text: string): Message {
    return new Message(text, { variant: "error", duration: 0, position: null });
  }
  /** A field of the form is wrong, and only the server can tell ("that email is already used"): the
   *  field says it in its place until it is edited or the form is sent again. Several at once: a map. */
  static invalid(field: string, text: string): Message;
  static invalid(fieldErrors: Record<string, string>): Message;
  static invalid(field: string | Record<string, string>, text?: string): Message {
    const fieldErrors = typeof field === "string" ? { [field]: text ?? "" } : { ...field };
    return new Message(Object.values(fieldErrors).join("\n"), { variant: "error", duration: 0, position: null, fieldErrors });
  }
  /** The same message, naming one more field that is wrong. */
  withFieldError(field: string, text: string): Message {
    const before = this.options.fieldErrors ?? {};
    const fieldErrors = { ...before, [field]: text };
    // the text is the list of the fields' messages unless somebody wrote another
    const listed = Object.values(before).join("\n") === this.text;
    return new Message(listed ? Object.values(fieldErrors).join("\n") : this.text, { ...this.options, fieldErrors });
  }
  static contrast(text: string): Message {
    return new Message(text, { variant: "contrast", duration: 3000, position: null });
  }
  /** A toast with an Undo button that runs `undoActionId` on the same component. */
  static undoable(text: string, undoActionId: string, undoParameters?: Record<string, unknown>): Message {
    return new Message(text, { undoActionId, undoParameters });
  }

  toWire(): Json {
    const o = this.options;
    const variant = o.variant ?? "success";
    return {
      variant,
      position: o.position === undefined ? "middle" : (o.position ?? undefined),
      title: o.title ?? "",
      text: this.text,
      duration: o.duration ?? (variant === "error" ? 0 : 5000),
      undoLabel: o.undoLabel,
      undoActionId: o.undoActionId,
      undoParameters: o.undoParameters,
      persistence: o.persistence,
      key: o.key,
      actions: o.actions?.length ? o.actions.map((a) => a.toWire()) : undefined,
      fieldErrors: o.fieldErrors && Object.keys(o.fieldErrors).length ? o.fieldErrors : undefined,
    };
  }
}

/** A command for the client: navigate, set the window title, close a modal, emit an event… */
export class UICommand {
  constructor(
    readonly type: string,
    readonly data?: unknown,
    readonly targetComponentId = "ux_main",
  ) {}

  static navigateTo(route: string): UICommand {
    return new UICommand("NavigateTo", route);
  }
  static setWindowTitle(title: string): UICommand {
    return new UICommand("SetWindowTitle", title);
  }
  static closeModal(eventName?: string, payload?: unknown): UICommand {
    return new UICommand("CloseModal", eventName ? { eventName, detail: payload } : undefined);
  }
  static dispatchEvent(eventName: string, payload?: unknown): UICommand {
    return new UICommand("DispatchEvent", { eventName, detail: payload });
  }
  static markAsDirty(): UICommand {
    return new UICommand("MarkAsDirty");
  }
  static markAsClean(): UICommand {
    return new UICommand("MarkAsClean");
  }
  static pushStateToHistory(route: string): UICommand {
    return new UICommand("PushStateToHistory", route);
  }
  static runAction(actionId: string, parameters?: Record<string, unknown>): UICommand {
    return new UICommand("RunAction", { actionId, parameters });
  }
  /** A file to download, its bytes inside the answer (for large or private-by-link files, return a Document). */
  static downloadFile(filename: string, mimeType: string, content: Uint8Array): UICommand {
    return new UICommand("DownloadFile", { filename, mimeType, base64Content: Buffer.from(content).toString("base64") });
  }
  /** Moves the focus to a field (its id: "amount") or to any component with that id, and brings it into
   *  view. Mirrors Java's UICommand.focus (experimental). */
  static focus(targetId: string): UICommand {
    return new UICommand("Focus", targetId);
  }
  static announce(text: string): UICommand {
    return new UICommand("Announce", { text, assertive: false });
  }

  toWire(target: string): Json {
    return { targetComponentId: this.targetComponentId === "ux_main" ? target : this.targetComponentId, type: this.type, data: this.data };
  }
}

export type BannerTheme = "INFO" | "SUCCESS" | "WARNING" | "DANGER";

/** A banner an action shows on the current page. */
export class PageBanner {
  constructor(
    readonly theme: BannerTheme,
    readonly title: string,
    readonly description = "",
    readonly closeable = false,
    readonly timeoutSeconds = 0,
  ) {}
}

/** Banners with an explicit mode: replace the page's action banners, or append to them. */
export class PageBanners {
  private constructor(
    readonly banners: PageBanner[],
    readonly appending: boolean,
  ) {}
  static replace(...banners: PageBanner[]): PageBanners {
    return new PageBanners(banners, false);
  }
  static append(...banners: PageBanner[]): PageBanners {
    return new PageBanners(banners, true);
  }
}

/** An error whose message the user is meant to read (shown as written by the error boundary). */
export class UserFacingException extends Error {
  readonly title?: string;
  constructor(message: string, title?: string) {
    super(message);
    this.name = "UserFacingException";
    this.title = title;
  }
}

/** The record a route names does not exist (Java's NoSuchElementException while a route loads): thrown
 *  from `view` / `edit` / a hydrate, a load answers the not-found page; an action, this message. */
export class RecordNotFound extends UserFacingException {
  constructor(
    readonly recordId: string,
    readonly heading?: string,
  ) {
    super(heading ?? "This record no longer exists. Reload the list to see the current records.");
  }
}

/** A request the caller may not perform: answered 403, the reason only logged. */
export class MateuForbiddenException extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "MateuForbiddenException";
  }
}
