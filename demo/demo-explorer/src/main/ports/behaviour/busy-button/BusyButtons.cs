// The C# twin (Mateu.NET): the busy label is one of the [ActionOptions] knobs, composed with [Button].
using Mateu.Uidl;

[UI("busy-buttons"), Title("Busy buttons")]
public class BusyButtons
{
    public int DelaySeconds { get; set; } = 3;

    public string Notes { get; set; } = "";

    [Button("Save"), ActionOptions(BusyLabel = "Saving…")]
    public async Task<Message> Save()
    {
        await Task.Delay(DelaySeconds * 1000);
        return new Message("Saved");
    }

    // no busy label: the button keeps its own label beside the spinner
    [Button("Publish")]
    public async Task<Message> Publish()
    {
        await Task.Delay(DelaySeconds * 1000);
        return new Message("Published");
    }

    [Button("Ping")]
    public Message Ping() => new Message("Pong — the screen stayed usable");
}
