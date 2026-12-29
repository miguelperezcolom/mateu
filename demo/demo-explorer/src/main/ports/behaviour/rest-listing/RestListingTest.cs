// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class RestListingTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/rest-listing/check");
        if (!page.Component.ToJsonString().Contains("Orders over REST"))
            throw new System.InvalidOperationException("Missing Orders over REST");
    }
}
