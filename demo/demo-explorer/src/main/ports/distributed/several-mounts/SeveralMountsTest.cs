// Set MATEU_SPECS_DIR to src/main/ports/distributed/several-mounts/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class SeveralMountsTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("/yaml-mount"))
            throw new System.InvalidOperationException("Missing /yaml-mount");
    }
}
