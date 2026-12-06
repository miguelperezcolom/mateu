// What an action returns besides a new screen: messages (toasts), commands, banners.
import type { Json } from "../dtos/build.js";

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
    return new UICommand("CloseModal", eventName ? { event: eventName, detail: payload } : undefined);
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

/** A request the caller may not perform: answered 403, the reason only logged. */
export class MateuForbiddenException extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "MateuForbiddenException";
  }
}
