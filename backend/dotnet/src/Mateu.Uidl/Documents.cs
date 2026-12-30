namespace Mateu.Uidl;

/// <summary>What the client does with a <see cref="Document"/>: show it (<c>Inline</c> — a PDF
/// opens in a new tab) or save it (<c>Attachment</c>). (Mirrors Java's DocumentDisposition.)</summary>
public enum DocumentDisposition { Inline, Attachment }

/// <summary>A document produced by an action — an invoice, a registration card, a report. Return it
/// from an action method (alone or in a list with messages and commands) and the client shows it or
/// downloads it. Small documents travel inside the response; large ones and every lazy one are
/// parked on the server and fetched once from <c>{baseUrl}/mateu/v3/documents/{token}</c>.
/// EXPERIMENTAL (documents API, 2026-10). (Mirrors Java's io.mateu.uidl.data.Document.)</summary>
public sealed record Document
{
    public const string PdfMediaType = "application/pdf";

    public Document(string filename, string? mediaType, byte[]? content, Func<byte[]>? lazyContent = null,
        DocumentDisposition disposition = DocumentDisposition.Attachment, bool print = false)
    {
        ArgumentNullException.ThrowIfNull(filename);
        if (content is null && lazyContent is null)
            throw new ArgumentException("A document needs content or lazyContent");
        Filename = filename;
        MediaType = string.IsNullOrWhiteSpace(mediaType) ? "application/octet-stream" : mediaType;
        Content = content;
        LazyContent = lazyContent;
        Disposition = disposition;
        // an attachment is never printed: printing needs it shown
        Print = disposition == DocumentDisposition.Inline && print;
    }

    public string Filename { get; }
    public string MediaType { get; }
    public byte[]? Content { get; }
    public Func<byte[]>? LazyContent { get; }
    public DocumentDisposition Disposition { get; }
    public bool Print { get; }

    /// <summary>Whether the bytes are only produced when the browser fetches them.</summary>
    public bool ProducedOnDemand => Content is null;

    /// <summary>The bytes: the content when given, else what the lazy producer returns.</summary>
    public byte[] Bytes() => Content ?? LazyContent!();

    public static Document Inline(string filename, string mediaType, byte[] content) =>
        new(filename, mediaType, content, null, DocumentDisposition.Inline);

    public static Document Attachment(string filename, string mediaType, byte[] content) =>
        new(filename, mediaType, content, null, DocumentDisposition.Attachment);

    /// <summary>A PDF shown inline — preview it, then print or save it from the viewer.</summary>
    public static Document Pdf(string filename, byte[] content) => Inline(filename, PdfMediaType, content);

    /// <summary>Bytes produced only when the browser fetches the document (always by URL).</summary>
    public static Document Lazy(string filename, string mediaType, Func<byte[]> content) =>
        new(filename, mediaType, null, content ?? throw new ArgumentNullException(nameof(content)));

    public Document ShowInline() => new(Filename, MediaType, Content, LazyContent, DocumentDisposition.Inline, Print);

    public Document Downloaded() => new(Filename, MediaType, Content, LazyContent, DocumentDisposition.Attachment);

    /// <summary>Shown and handed to the browser's print dialog at once.</summary>
    public Document Printed() => new(Filename, MediaType, Content, LazyContent, DocumentDisposition.Inline, true);
}

/// <summary>Paper sizes of a <see cref="PageSetup"/>.</summary>
public enum PaperSize { A4, Letter }

/// <summary>The sizes of <see cref="PaperSize"/> in PostScript points (1/72 inch).</summary>
public static class PaperSizes
{
    public static float WidthPt(this PaperSize paper) => paper == PaperSize.Letter ? 612f : 595.28f;

    public static float HeightPt(this PaperSize paper) => paper == PaperSize.Letter ? 792f : 841.89f;
}

/// <summary>How an <see cref="IDocumentRenderer"/> lays a document out. The header and footer are plain text
/// repeated on every page; <c>{page}</c>, <c>{pages}</c> and <c>{title}</c> are replaced by the page number, the
/// page count and <c>Title</c>. Each may hold up to three parts separated by <c>|</c> — left, centre and right.
/// EXPERIMENTAL (documents API). (Mirrors Java's io.mateu.uidl.data.PageSetup.)</summary>
public sealed record PageSetup
{
    /// <summary>The default footer: the page number on the right.</summary>
    public const string PageNumbers = "||{page} / {pages}";

    private readonly float _marginMm = 18;

    public PaperSize Paper { get; init; } = PaperSize.A4;
    public bool Landscape { get; init; }

    /// <summary>The margin on every side, in millimetres; 18 when not positive.</summary>
    public float MarginMm
    {
        get => _marginMm;
        init => _marginMm = value <= 0 ? 18 : value;
    }

    public string? Title { get; init; }
    public string? Header { get; init; }
    public string? Footer { get; init; }

    /// <summary>A4 portrait, 18 mm margins, page numbers in the footer.</summary>
    public static PageSetup A4() => new() { Footer = PageNumbers };

    /// <summary>US Letter portrait, 18 mm margins, page numbers in the footer.</summary>
    public static PageSetup Letter() => new() { Paper = PaperSize.Letter, Footer = PageNumbers };
}

/// <summary>Turns HTML into a printable document (a PDF) — a port for invoices, registration cards and reports.
/// <b>Mateu ships no implementation</b>: your application implements it with the library of its choice and
/// returns the bytes from an action wrapped in a <see cref="Document"/>. EXPERIMENTAL (documents API).
/// (Mirrors Java's io.mateu.uidl.interfaces.DocumentRenderer.)</summary>
public interface IDocumentRenderer
{
    /// <summary>The media type of what <see cref="Render(string, PageSetup)"/> produces.</summary>
    string MediaType => Document.PdfMediaType;

    /// <summary>Renders <paramref name="html"/> laid out by <paramref name="setup"/>.</summary>
    byte[] Render(string html, PageSetup setup);

    /// <summary>Renders <paramref name="html"/> on A4 with page numbers.</summary>
    byte[] Render(string html) => Render(html, PageSetup.A4());
}
