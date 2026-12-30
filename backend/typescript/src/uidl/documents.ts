// Documents produced by actions — an invoice, a registration card, a report (EXPERIMENTAL; Java's Document,
// PageSetup and DocumentRenderer). Return a Document from an action, alone or in a list with messages, and the
// client shows it (inline: a PDF opens in a new tab) or downloads it (attachment). Small ones travel inside the
// answer; large, lazy and ACTIVE ones (HTML, SVG, XML, scripts) are kept on the server and fetched once from
// <baseUrl>/mateu/v3/documents/<token>.
//
//   @toolbar() async invoice() { return Document.pdf(`invoice-${this.id}.pdf`, await renderer.render(html)); }

export type DocumentDisposition = "inline" | "attachment";

export type DocumentContent = Uint8Array | (() => Uint8Array | Promise<Uint8Array>);

export class Document {
  readonly mediaType: string;
  readonly print: boolean;

  constructor(
    readonly filename: string,
    mediaType: string,
    /** The bytes, or a function producing them when the browser fetches the document. */
    readonly content: DocumentContent,
    readonly disposition: DocumentDisposition = "attachment",
    print = false,
  ) {
    if (!content) throw new Error("A document needs content");
    this.mediaType = mediaType?.trim() ? mediaType : "application/octet-stream";
    // an attachment is never printed: printing needs it shown
    this.print = disposition === "inline" && print;
  }

  /** Shown by the client (a PDF opens in a new tab). */
  static inline(filename: string, mediaType: string, content: Uint8Array): Document {
    return new Document(filename, mediaType, content, "inline");
  }

  /** Downloaded. */
  static attachment(filename: string, mediaType: string, content: Uint8Array): Document {
    return new Document(filename, mediaType, content, "attachment");
  }

  /** A PDF shown inline: preview it, then print or save it from the viewer. */
  static pdf(filename: string, content: Uint8Array): Document {
    return Document.inline(filename, "application/pdf", content);
  }

  /** The bytes are produced only when the browser fetches the document (always by URL). */
  static lazy(filename: string, mediaType: string, content: () => Uint8Array | Promise<Uint8Array>): Document {
    return new Document(filename, mediaType, content, "attachment");
  }

  showInline(): Document {
    return new Document(this.filename, this.mediaType, this.content, "inline", this.print);
  }

  downloaded(): Document {
    return new Document(this.filename, this.mediaType, this.content, "attachment");
  }

  /** Shown and handed to the browser's print dialog at once. */
  printed(): Document {
    return new Document(this.filename, this.mediaType, this.content, "inline", true);
  }

  async bytes(): Promise<Uint8Array> {
    return typeof this.content === "function" ? this.content() : this.content;
  }
}

export interface PageSetup {
  paper: "A4" | "LETTER";
  landscape: boolean;
  /** The margin on every side, in millimetres. */
  marginMm: number;
  /** Document title (PDF metadata and {title}). */
  title?: string;
  /** Running header / footer: plain text, {page} {pages} {title}; up to three parts separated by | (left|centre|right). */
  header?: string;
  footer?: string;
}

export const PageSetup = {
  /** A4 portrait, 18 mm margins, page numbers in the footer. */
  a4: (over: Partial<PageSetup> = {}): PageSetup => ({ paper: "A4", landscape: false, marginMm: 18, footer: "||{page} / {pages}", ...over }),
  letter: (over: Partial<PageSetup> = {}): PageSetup => PageSetup.a4({ paper: "LETTER", ...over }),
};

/** Turns HTML into a printable document. Mateu ships none: the application implements it with its library. */
export interface DocumentRenderer {
  /** What `render` produces (a PDF when absent). */
  readonly mediaType?: string;
  /** `setup` defaults to PageSetup.a4(). */
  render(html: string, setup?: PageSetup): Uint8Array | Promise<Uint8Array>;
}
