// Set MATEU_SPECS_DIR to src/main/ports/distributed/client-vs-server/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class ClientVsServerTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("/mf-fast"))
            throw new System.InvalidOperationException("Missing /mf-fast");
    }
}
