// Set MATEU_SPECS_DIR to src/main/ports/distributed/embedded-chrome/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class EmbeddedChromeTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("COMPACT"))
            throw new System.InvalidOperationException("Missing COMPACT");
    }
}
