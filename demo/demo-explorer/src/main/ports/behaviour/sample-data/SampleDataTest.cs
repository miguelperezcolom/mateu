// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class SampleDataTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/sample-data/forecast");
        if (!page.Component.ToJsonString().Contains("Forecast"))
            throw new System.InvalidOperationException("Missing Forecast");
    }
}
