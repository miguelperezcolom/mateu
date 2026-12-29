// Run five steps and report completion.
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
    }
}
