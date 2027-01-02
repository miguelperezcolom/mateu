// A change under review. A line's number opens a form under it (with Shift, for all the lines from the
// last one); the comments are kept in the page and sent together.
using Mateu.Dtos;
using Mateu.Uidl;

public class Remark
{
    public int Line { get; set; }
    public int EndLine { get; set; }
    public string Side { get; set; } = "after";
    public string Author { get; set; } = "";
    public string Text { get; set; } = "";
    public bool Sent { get; set; }
}

[UI("change-review"), Title("Review a change")]
public class ChangeReview : IComponentTreeSupplier
{
    private const string Before =
        "# Opening hours and prices of the museum.\n" +
        "rooms:\n" +
        "  - name: Klimt\n" +
        "    capacity: 40\n" +
        "    guide: Ana\n" +
        "  - name: Schiele\n" +
        "    capacity: 25\n" +
        "prices:\n" +
        "  adult: 19.0\n" +
        "  child: 9.5\n" +
        "  # Children under six come in free.\n" +
        "  free_until: 6\n" +
        "cafe:\n" +
        "  opens: \"10:00\"\n" +
        "  closes: \"18:00\"\n";

    private const string After =
        "# Opening hours and prices of the museum.\n" +
        "rooms:\n" +
        "  - name: Klimt\n" +
        "    capacity: 55\n" +
        "    guide: Ana\n" +
        "    audio: true\n" +
        "  - name: Schiele\n" +
        "    capacity: 25\n" +
        "prices:\n" +
        "  adult: 21.0\n" +
        "  child: 9.5\n" +
        "  # Children under six come in free.\n" +
        "  free_until: 6\n" +
        "cafe:\n" +
        "  opens: \"10:00\"\n" +
        "  closes: \"18:00\"\n";

    public List<Remark> Remarks { get; set; } =
        [new() { Line = 10, EndLine = 10, Author = "Ana", Text = "Is this for the whole year?", Sent = true }];

    /// <summary>The lines being commented on; 0: none.</summary>
    public int Line { get; set; }
    public int EndLine { get; set; }
    public string Side { get; set; } = "after";
    public string Comment { get; set; } = "";

    public IComponent Component()
    {
        var notes = Remarks.Select((r, at) => new CodeNote { Line = r.Line, EndLine = r.EndLine, Side = r.Side, Content = Written(r, at) })
            .ToList();
        if (Line > 0) notes.Add(new CodeNote { Line = Line, EndLine = EndLine, Side = Side, Content = Form() });
        return new VerticalLayout
        {
            Spacing = true,
            Content =
            [
                ToSend(),
                new Code
                {
                    Id = "review", FileName = "museum.yaml", Before = Before, CodeText = After, SideBySide = true,
                    LineNumbers = true, LineActionId = "commentOn", Notes = notes, Style = "width: 100%;",
                },
            ],
        };
    }

    private int Waiting() => Remarks.Count(r => !r.Sent);

    /// <summary>What is waiting to be sent, over the code.</summary>
    private IComponent ToSend()
    {
        var waiting = Waiting();
        return new HorizontalLayout
        {
            Spacing = true,
            Content = waiting == 0
                ? [new Text("Click a line's number to comment on it, and another with Shift for several.")]
                :
                [
                    new Button(waiting == 1 ? "Send 1 comment" : $"Send {waiting} comments", "send") { ButtonStyle = "primary" },
                    new Text("Nobody else sees them until then."),
                ],
        };
    }

    private static IComponent Written(Remark remark, int at)
    {
        var thread = new CommentThread
        {
            Comments = [new Comment { Author = remark.Author, Timestamp = remark.Sent ? null : "Not sent yet", Text = remark.Text }],
        };
        if (remark.Sent) return thread;
        var remove = new Button("Remove", "remove")
        {
            Parameters = new Dictionary<string, object?> { ["at"] = at }, ButtonStyle = "tertiary",
        };
        return new VerticalLayout { Content = [thread, remove] };
    }

    private static IComponent Form() => new VerticalLayout
    {
        Spacing = true,
        Content =
        [
            new FormField { FieldId = "comment", Label = "Comment", Stereotype = "textarea", Style = "width: 100%;" },
            new HorizontalLayout
            {
                Spacing = true,
                Content =
                [
                    new Button("Add to the review", "add") { ButtonStyle = "primary" },
                    new Button("Cancel", "cancel") { ButtonStyle = "tertiary" },
                ],
            },
        ],
    };

    [Action]
    public object CommentOn(RunActionRqDto rq)
    {
        Line = int.Parse($"{rq.Parameters["_line"]}");
        EndLine = rq.Parameters.TryGetValue("_endLine", out var end) ? int.Parse($"{end}") : Line;
        Side = rq.Parameters.TryGetValue("_side", out var side) && $"{side}" == "before" ? "before" : "after";
        return new object[] { this, UICommandDto.Focus("comment") }; // what was written in the form stays
    }

    [Action]
    public object Add()
    {
        if (string.IsNullOrWhiteSpace(Comment)) return Message.Invalid("comment", "Write the comment first");
        Remarks = [.. Remarks, new Remark { Line = Line, EndLine = EndLine, Side = Side, Author = "You", Text = Comment.Trim() }];
        return Cancel();
    }

    [Action]
    public object Cancel()
    {
        Line = 0;
        EndLine = 0;
        Comment = "";
        return this;
    }

    [Action]
    public object Remove(RunActionRqDto rq)
    {
        var at = int.Parse($"{rq.Parameters["at"]}");
        Remarks = Remarks.Where((_, i) => i != at).ToList();
        return this;
    }

    [Action]
    public object Send()
    {
        var sent = Waiting();
        // here they would be saved, all at once
        foreach (var remark in Remarks) remark.Sent = true;
        return new object[] { this, Message.Success(sent == 1 ? "1 comment sent" : $"{sent} comments sent") };
    }
}
