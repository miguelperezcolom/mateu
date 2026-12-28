// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class EnvironmentsTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/environments/where");
        if (!page.Component.ToJsonString().Contains("Served by"))
            throw new System.InvalidOperationException("Missing Served by");
    }
}
