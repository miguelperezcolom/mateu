// Set MATEU_SPECS_DIR to src/main/ports/distributed/cross-backend/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class CrossBackendTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("/reports/sales"))
            throw new System.InvalidOperationException("Missing /reports/sales");
    }
}
