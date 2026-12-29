// Compare a slow save, a retried read and a timed-out write.
using Mateu.Uidl;

[UI("slow-actions"), Title("A slow, unreliable backend")]
public class SlowActions
{
    [Help("How long 'Slow save' takes on the server")] public int DelaySeconds { get; set; } = 3;

    static int saves, reads;

    [Button("Slow save")]
    public async Task<Message> SlowSave()
    {
        await Task.Delay(Math.Clamp(DelaySeconds, 0, 30) * 1000);
        return new($"Saved — the server received {Interlocked.Increment(ref saves)} save(s) so far", MessageVariant.Success);
    }

    [Button("Flaky read"), ActionOptions(TimeoutMillis = 1500, Idempotent = true)]
    public async Task<Message> FlakyRead()
    {
        var call = Interlocked.Increment(ref reads);
        if (call % 2 == 1) await Task.Delay(4000);
        return new($"Read OK on server call #{call} (the timed-out attempt was retried)", MessageVariant.Success);
    }

    [Button("Write that times out"), ActionOptions(TimeoutMillis = 1500)]
    public async Task<Message> WriteThatTimesOut()
    {
        await Task.Delay(4000);
        return new("Finally saved", MessageVariant.Success);
    }
}
