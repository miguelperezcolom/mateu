// The host supplies the news and tips or shows their fallbacks.
using Mateu.Uidl;

[UI("content-slots"), Title("Content slots")]
public class ContentSlots
{
    [ReadOnly] public string Screen { get; set; } = "A screen with two content slots";
    [ContentSlot(Key = "explorer.distributed.news", Fallback = "No news today (the content service did not answer)", TimeoutMs = 500)]
    public string News { get; set; } = "";
    [ContentSlot(Key = "explorer.distributed.tips", Fallback = "Tip: the content service is slow today — this is the slot's fallback", TimeoutMs = 500)]
    public string Tips { get; set; } = "";
}
