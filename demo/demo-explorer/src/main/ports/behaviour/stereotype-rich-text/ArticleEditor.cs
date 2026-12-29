// The three fields keep HTML, Markdown and HTML source respectively.
using Mateu.Uidl;

[UI("article"), Title("Article")]
public class ArticleEditor
{
    [Stereotype("richText")] public string Body { get; set; } = "<p>Rooms with a <strong>sea view</strong> are booked first.</p>";
    [Stereotype("markdown")] public string Summary { get; set; } = "**Two** nights, *half board*.\n\n- airport transfer\n- late check-out";
    [Stereotype("html")] public string Footer { get; set; } = "<em>Prices include VAT.</em>";

    [Button] public Message Save() => new("Body as stored: " + Body, MessageVariant.Success);
}
