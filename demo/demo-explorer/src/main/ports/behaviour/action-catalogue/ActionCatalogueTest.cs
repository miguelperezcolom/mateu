// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class ActionCatalogueTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/action-catalogue/page");
        if (!page.Component.ToJsonString().Contains("behaviourPing"))
            throw new System.InvalidOperationException("Missing behaviourPing");
    }
}
