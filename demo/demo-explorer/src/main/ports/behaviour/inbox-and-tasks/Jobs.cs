// Share a demo inbox between the index and export jobs.
using Mateu.Uidl;

[UI("inbox-and-tasks"), Title("Jobs")]
public class Jobs
{
    [Button("Rebuild index")]
    public LongTaskRun RebuildIndex() => LongTask.Create("Rebuilding the search index…")
        .WithProgressBar()
        .Done("Done", "The index was rebuilt")
        .Run(Steps);

    static async IAsyncEnumerable<object> Steps(ProgressReporter progress)
    {
        for (int i = 1; i <= 5; i++)
        {
            await Task.Delay(700);
            yield return progress.Step($"Shard {i} of 5", i, 5);
        }
        InboxDemoApp.Notify("Index rebuilt", "5 shards");
    }

    [Button("Export in the background"), ActionOptions(Background = true)]
    public Message ExportInTheBackground()
    {
        _ = Task.Run(async () => {
            await Task.Delay(3000);
            InboxDemoApp.Notify("Export ready", "Your export finished in the background");
        });
        return new("Export started — you will find it in the inbox (the bell) in a few seconds");
    }
}

[App("Inbox demo")]
public class InboxDemoApp : INotificationsSupplier
{
    static readonly List<AppNotification> Inbox = [new("welcome", "Welcome", "This is the demo inbox", null, true, "now")];
    [MenuItem("Jobs")] public Jobs Jobs() => new();

    public static void Notify(string title, string text)
    {
        lock (Inbox) Inbox.Insert(0, new(Guid.NewGuid().ToString(), title, text, null, true, DateTime.Now.ToString("HH:mm:ss")));
    }

    public IReadOnlyList<AppNotification> Notifications() { lock (Inbox) return Inbox.ToList(); }
    public void MarkNotificationsRead(IReadOnlyList<string> ids)
    {
        lock (Inbox)
            for (int i = 0; i < Inbox.Count; i++)
                if (ids.Contains("all") || ids.Contains(Inbox[i].Id)) Inbox[i] = Inbox[i] with { Unread = false };
    }
}
