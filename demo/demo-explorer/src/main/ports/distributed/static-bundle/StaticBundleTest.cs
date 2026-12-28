// Set MATEU_SPECS_DIR to remotes/static-remote/src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class StaticBundleTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/faq");
        if (!page.Component.ToJsonString().Contains("Frequently asked questions"))
            throw new System.InvalidOperationException("Missing Frequently asked questions");
    }
}
