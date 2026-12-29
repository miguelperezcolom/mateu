// Run five steps and report completion.
using Mateu.Uidl;

[UI("long-tasks"), Title("Nightly rate update")]
public class NightlyRateUpdate
{
    [Button("Update 5 rate plans")]
    public LongTaskRun Update() => LongTask.Create("Updating rate plans")
        .WithProgressBar()
        .Done("Rates updated", "All 5 rate plans were recalculated")
        .Run(Steps);

    static async IAsyncEnumerable<object> Steps(ProgressReporter progress)
    {
        for (int i = 1; i <= 5; i++)
        {
            await Task.Delay(600);
            yield return progress.Step($"Rate plan {i} of 5", i, 5);
        }
    }
}
