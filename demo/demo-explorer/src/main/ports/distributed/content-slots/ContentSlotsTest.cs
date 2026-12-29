// Set MATEU_SPECS_DIR to src/main/ports/distributed/content-slots/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class ContentSlotsTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("No news today"))
            throw new System.InvalidOperationException("Missing No news today");
    }
}
