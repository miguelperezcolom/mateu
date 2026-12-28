// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class RestSourcesTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/rest-sources/planets");
        if (!page.Component.ToJsonString().Contains("Population"))
            throw new System.InvalidOperationException("Missing Population");
    }
}
