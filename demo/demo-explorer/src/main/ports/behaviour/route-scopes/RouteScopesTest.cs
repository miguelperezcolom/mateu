// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class RouteScopesTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/route-scopes/planet");
        if (!page.Component.ToJsonString().Contains("state.climate"))
            throw new System.InvalidOperationException("Missing state.climate");
    }
}
